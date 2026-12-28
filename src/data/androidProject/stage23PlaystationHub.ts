import type { SourceFileEntry } from '../types';

export const stage23PlaystationHubFiles: SourceFileEntry[] = [
  {
    path: 'core/native/src/main/cpp/nexora_psp_jni.cpp',
    module: ':core:native',
    language: 'cpp',
    description:
      'Layer JNI C++20 nyata untuk core native PPSSPP (libppsspp_jni.so) via dlopen/dlsym, validasi header ISO/CSO/PBP/ELF, manajemen ANativeWindow, deteksi Vulkan/GLES3/AAudio/OpenSL ES, serta lifecycle state machine tanpa simulasi palsu.',
    content: `#include <android/log.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <jni.h>
#include <sys/stat.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cctype>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <sstream>
#include <string>

#define LOG_TAG "NexoraPspJni"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {

enum class CoreLifecycleState {
    Unloaded = 0,
    LibraryLoaded = 1,
    Initialized = 2,
    GameLoaded = 3,
    Running = 4,
    Paused = 5,
    Stopped = 6
};

struct PpssppSymbols {
    void* handle = nullptr;
    bool hasJniOnLoad = false;
    bool hasNativeAppInit = false;
    bool hasNativeAppQueryConfig = false;
    bool hasNativeAppPause = false;
    bool hasNativeAppResume = false;
    bool hasNativeAppShutdown = false;
    bool hasNativeAppSendMessage = false;
    bool hasNativeAppKey = false;
    bool hasNativeAppAxis = false;
    bool hasNativeAppTouch = false;
    bool hasNativeAppAudioInit = false;
    bool hasNativeAppAudioShutdown = false;
    bool hasNativeAppDisplayInit = false;
    bool hasNativeAppDisplayRender = false;
    bool hasNativeAppBackbufferResize = false;
    bool hasNativeAppLoadFile = false;
    int exportedNativeAppCount = 0;

    void* fnInit = nullptr;
    void* fnQueryConfig = nullptr;
    void* fnSendMessage = nullptr;
    void* fnKey = nullptr;
    void* fnAxis = nullptr;
    void* fnTouch = nullptr;
    void* fnPause = nullptr;
    void* fnResume = nullptr;
    void* fnShutdown = nullptr;
    void* fnAudioInit = nullptr;
    void* fnAudioShutdown = nullptr;
    void* fnDisplayInit = nullptr;
    void* fnDisplayRender = nullptr;
    void* fnBackbufferResize = nullptr;
    void* fnLoadFile = nullptr;
};

std::mutex g_mutex;
CoreLifecycleState g_state = CoreLifecycleState::Unloaded;
PpssppSymbols g_syms;
ANativeWindow* g_window = nullptr;
std::atomic<int> g_surfaceWidth{0};
std::atomic<int> g_surfaceHeight{0};
std::atomic<int> g_buttonMask{0};
std::atomic<float> g_analogX{0.0f};
std::atomic<float> g_analogY{0.0f};
std::atomic<bool> g_audioEnabled{true};
std::atomic<int> g_audioVolumePct{85};
std::atomic<bool> g_vulkanPreferred{false};
std::atomic<int> g_resolutionScale{2};
std::atomic<int> g_activeSlot{0};

std::string g_lastError;
std::string g_errorCode;
std::string g_loadedLibPath;
std::string g_nativeLibDir;
std::string g_apkSourceDir;
bool g_vulkanFallbackActive = false;
std::string g_loadedGameUri;
std::string g_loadedGameFormat;
std::string g_dataDir;
std::string g_assetsDir;
bool g_assetsReady = false;
bool g_nativeCoreInited = false;
bool g_gameLoaded = false;
bool g_launchTestPassed = false;
jclass g_nativeAppClass = nullptr;
std::string g_lastLaunchTestDetail;
std::string g_activeBackend = "OpenGL ES 3.0";
std::string g_activeAudioBackend = "None";

// Resolves org.ppsspp.ppsspp.NativeApp as a cached global reference so calls into
// libppsspp_jni.so use the exact JNI class context rather than PspNativeCore.
jclass resolveNativeAppClassLocked(JNIEnv* env, jclass fallbackClazz) {
    if (g_nativeAppClass != nullptr) {
        return g_nativeAppClass;
    }
    if (env == nullptr) return fallbackClazz;
    jclass local = env->FindClass("org/ppsspp/ppsspp/NativeApp");
    if (env->ExceptionCheck()) {
        env->ExceptionClear();
        local = nullptr;
    }
    if (local != nullptr) {
        jobject globalObj = env->NewGlobalRef(local);
        env->DeleteLocalRef(local);
        if (globalObj != nullptr) {
            g_nativeAppClass = reinterpret_cast<jclass>(globalObj);
            return g_nativeAppClass;
        }
    }
    return fallbackClazz;
}

void releaseNativeAppClassLocked(JNIEnv* env) {
    if (g_nativeAppClass != nullptr && env != nullptr) {
        env->DeleteGlobalRef(g_nativeAppClass);
        g_nativeAppClass = nullptr;
    }
}

#if defined(__aarch64__)
constexpr const char* kCompiledAbi = "arm64-v8a";
constexpr bool kIs64Bit = true;
#elif defined(__arm__)
constexpr const char* kCompiledAbi = "armeabi-v7a";
constexpr bool kIs64Bit = false;
#else
constexpr const char* kCompiledAbi = "unknown";
constexpr bool kIs64Bit = (sizeof(void*) == 8);
#endif

std::string jstringToUtf8(JNIEnv* env, jstring value) {
    if (!value) return "";
    const char* chars = env->GetStringUTFChars(value, nullptr);
    if (!chars) return "";
    std::string out(chars);
    env->ReleaseStringUTFChars(value, chars);
    return out;
}

std::string jsonEscape(const std::string& input) {
    std::string out;
    out.reserve(input.size() + 8);
    for (unsigned char c : input) {
        switch (c) {
            case '"':
                out.push_back('\\\\');
                out.push_back('"');
                break;
            case '\\\\':
                out.push_back('\\\\');
                out.push_back('\\\\');
                break;
            case '\\b':
                out.push_back('\\\\');
                out.push_back('b');
                break;
            case '\\f':
                out.push_back('\\\\');
                out.push_back('f');
                break;
            case '\\n':
                out.push_back('\\\\');
                out.push_back('n');
                break;
            case '\\r':
                out.push_back('\\\\');
                out.push_back('r');
                break;
            case '\\t':
                out.push_back('\\\\');
                out.push_back('t');
                break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
        }
    }
    return out;
}

bool probeDlopenAvailable(const char* libName) {
    void* h = dlopen(libName, RTLD_LAZY | RTLD_LOCAL);
    if (!h) return false;
    dlclose(h);
    return true;
}

bool readAtOffset(int fd, off64_t offset, uint8_t* out, size_t len) {
    size_t total = 0;
    while (total < len) {
        ssize_t n = pread64(fd, out + total, len - total, offset + static_cast<off64_t>(total));
        if (n <= 0) return false;
        total += static_cast<size_t>(n);
    }
    return true;
}

struct GameValidationResult {
    bool valid = false;
    std::string format;
    std::string error;
    uint64_t sizeBytes = 0;
};

GameValidationResult validateGameFileDescriptor(int fd, const std::string& nameOrHint) {
    GameValidationResult res;
    if (fd < 0) {
        res.error = "File descriptor game tidak valid (SAF openFileDescriptor gagal).";
        return res;
    }

    struct stat64 st {};
    if (fstat64(fd, &st) != 0 || st.st_size <= 0) {
        res.error = "Ukuran file game kosong atau tidak dapat dibaca.";
        return res;
    }
    res.sizeBytes = static_cast<uint64_t>(st.st_size);

    std::string lower = nameOrHint;
    std::transform(lower.begin(), lower.end(), lower.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });

    uint8_t header[24] = {};
    if (!readAtOffset(fd, 0, header, sizeof(header))) {
        res.error = "Gagal membaca header awal file game.";
        return res;
    }

    // 1. Check CSO ("CISO" magic, valid block size, non-zero uncompressed size)
    if (std::memcmp(header, "CISO", 4) == 0) {
        if (res.sizeBytes < 64) {
            res.error = "Header CSO terpotong (< 64 byte).";
            return res;
        }
        uint64_t totalBytes = 0;
        std::memcpy(&totalBytes, header + 8, sizeof(uint64_t));
        uint32_t blockSize = 0;
        std::memcpy(&blockSize, header + 16, sizeof(uint32_t));
        if (totalBytes == 0 || blockSize == 0 || (blockSize & (blockSize - 1)) != 0 || blockSize > 65536) {
            res.error = "Header CSO tidak valid (totalBytes atau blockSize rusak).";
            return res;
        }
        res.valid = true;
        res.format = "CSO";
        return res;
    }

    // 2. Check PBP ("\\0PBP")
    if (header[0] == 0x00 && header[1] == 'P' && header[2] == 'B' && header[3] == 'P') {
        res.valid = true;
        res.format = "PBP";
        return res;
    }

    // 3. Check ELF ("\\x7fELF") for legal PSP homebrew executables
    if (header[0] == 0x7f && header[1] == 'E' && header[2] == 'L' && header[3] == 'F') {
        res.valid = true;
        res.format = "ELF";
        return res;
    }

    // 4. Check ISO9660 Primary Volume Descriptor at sector 16 (offset 0x8000 = 32768)
    if (res.sizeBytes >= 0x8800) {
        uint8_t pvd[2048] = {};
        if (readAtOffset(fd, 0x8000, pvd, sizeof(pvd))) {
            if (pvd[0] == 0x01 && std::memcmp(pvd + 1, "CD001", 5) == 0) {
                std::string pvdSys(reinterpret_cast<const char*>(pvd + 8), 32);
                if (pvdSys.find("PSP GAME") != std::string::npos || lower.find(".iso") != std::string::npos) {
                    res.valid = true;
                    res.format = "ISO";
                    return res;
                }
                res.error = "File ISO9660 valid ditemukan tetapi tidak ditandai sebagai UMD PSP GAME.";
                return res;
            }
        }
    }

    res.error = "Header file tidak dikenali sebagai ISO9660 PSP, CSO (CISO), PBP, atau ELF yang valid.";
    return res;
}

bool hasReadableFile(const std::string& path) {
    if (path.empty()) return false;
    struct stat st {};
    if (stat(path.c_str(), &st) != 0) return false;
    return S_ISREG(st.st_mode) && st.st_size > 0 && access(path.c_str(), R_OK) == 0;
}

bool hasReadableAssetsDir(const std::string& dir) {
    if (dir.empty()) return false;
    struct stat st {};
    if (stat(dir.c_str(), &st) != 0 || !S_ISDIR(st.st_mode)) return false;
    if (access(dir.c_str(), R_OK | X_OK) != 0) return false;
    const std::string base = (dir.back() == '/') ? dir : (dir + "/");
    return hasReadableFile(base + "LICENSE.TXT") &&
           hasReadableFile(base + "ppge_atlas.zim") &&
           hasReadableFile(base + "ui_atlas.zim") &&
           hasReadableFile(base + "compat.ini");
}

bool loadPpssppLibraryLocked() {
    if (g_syms.handle != nullptr) return true;

    dlerror();
    std::string attemptedPath = "libppsspp_jni.so";
    void* handle = dlopen("libppsspp_jni.so", RTLD_NOW | RTLD_LOCAL);
    std::string firstErr;
    if (!handle) {
        const char* err = dlerror();
        firstErr = err ? std::string(err) : "not found in default linker namespace";
        std::string combinedErr = "dlopen failed: " + firstErr;
        if (!g_nativeLibDir.empty()) {
            std::string fullPath = g_nativeLibDir;
            if (fullPath.back() != '/') fullPath.push_back('/');
            fullPath += "libppsspp_jni.so";
            attemptedPath = fullPath;
            dlerror();
            handle = dlopen(fullPath.c_str(), RTLD_NOW | RTLD_LOCAL);
            if (!handle) {
                const char* err2 = dlerror();
                std::string secondErr = err2 ? std::string(err2) : "not found at nativeLibraryDir";
                combinedErr += " | fallback(" + fullPath + "): " + secondErr;
            }
        }
        // Fallback for Android 10-15 useLegacyPackaging=false (uncompressed page-aligned inside base.apk)
        if (!handle && !g_apkSourceDir.empty() && std::string(kCompiledAbi) != "unknown") {
            std::string apkLibPath = g_apkSourceDir + "!/lib/" + kCompiledAbi + "/libppsspp_jni.so";
            attemptedPath = apkLibPath;
            dlerror();
            handle = dlopen(apkLibPath.c_str(), RTLD_NOW | RTLD_LOCAL);
            if (!handle) {
                const char* err3 = dlerror();
                std::string thirdErr = err3 ? std::string(err3) : "not found inside APK zip";
                combinedErr += " | apkFallback(" + apkLibPath + "): " + thirdErr;
            }
        }
        if (!handle) {
            g_lastError = combinedErr;
        }
    }

    if (!handle) {
        const std::string lowerErr = g_lastError;
        if (lowerErr.find("wrong ELF class") != std::string::npos ||
            lowerErr.find("EM_AARCH64") != std::string::npos ||
            lowerErr.find("EM_ARM") != std::string::npos ||
            lowerErr.find("is 32-bit instead of 64-bit") != std::string::npos ||
            lowerErr.find("is 64-bit instead of 32-bit") != std::string::npos ||
            lowerErr.find("not for this machine") != std::string::npos) {
            g_errorCode = "abi_mismatch";
        } else {
            g_errorCode = "library_missing";
        }
        g_loadedLibPath.clear();
        g_state = CoreLifecycleState::Unloaded;
        LOGW("%s", g_lastError.c_str());
        return false;
    }

    g_syms.handle = handle;
    g_syms.exportedNativeAppCount = 0;
    g_syms.hasJniOnLoad = (dlsym(handle, "JNI_OnLoad") != nullptr);

    auto resolve = [&](const char* sym, void** outPtr) -> bool {
        void* p = dlsym(handle, sym);
        if (p) {
            *outPtr = p;
            g_syms.exportedNativeAppCount++;
            return true;
        }
        return false;
    };

    g_syms.hasNativeAppInit = resolve("Java_org_ppsspp_ppsspp_NativeApp_init", &g_syms.fnInit);
    g_syms.hasNativeAppQueryConfig = resolve("Java_org_ppsspp_ppsspp_NativeApp_queryConfig", &g_syms.fnQueryConfig);
    g_syms.hasNativeAppSendMessage = resolve("Java_org_ppsspp_ppsspp_NativeApp_sendMessage", &g_syms.fnSendMessage);
    g_syms.hasNativeAppKey = resolve("Java_org_ppsspp_ppsspp_NativeApp_key", &g_syms.fnKey);
    g_syms.hasNativeAppAxis = resolve("Java_org_ppsspp_ppsspp_NativeApp_axis", &g_syms.fnAxis);
    g_syms.hasNativeAppTouch = resolve("Java_org_ppsspp_ppsspp_NativeApp_touch", &g_syms.fnTouch);
    g_syms.hasNativeAppPause = resolve("Java_org_ppsspp_ppsspp_NativeApp_pause", &g_syms.fnPause);
    g_syms.hasNativeAppResume = resolve("Java_org_ppsspp_ppsspp_NativeApp_resume", &g_syms.fnResume);
    g_syms.hasNativeAppShutdown = resolve("Java_org_ppsspp_ppsspp_NativeApp_shutdown", &g_syms.fnShutdown);
    g_syms.hasNativeAppAudioInit = resolve("Java_org_ppsspp_ppsspp_NativeApp_audioInit", &g_syms.fnAudioInit);
    g_syms.hasNativeAppAudioShutdown = resolve("Java_org_ppsspp_ppsspp_NativeApp_audioShutdown", &g_syms.fnAudioShutdown);
    g_syms.hasNativeAppDisplayInit = resolve("Java_org_ppsspp_ppsspp_NativeApp_displayInit", &g_syms.fnDisplayInit);
    g_syms.hasNativeAppDisplayRender = resolve("Java_org_ppsspp_ppsspp_NativeApp_displayRender", &g_syms.fnDisplayRender);
    g_syms.hasNativeAppBackbufferResize = resolve("Java_org_ppsspp_ppsspp_NativeApp_backbufferResize", &g_syms.fnBackbufferResize);
    g_syms.hasNativeAppLoadFile = resolve("Java_org_ppsspp_ppsspp_NativeApp_loadFile", &g_syms.fnLoadFile);

    if (!g_syms.hasJniOnLoad && g_syms.exportedNativeAppCount == 0) {
        g_lastError = "libppsspp_jni.so dimuat tetapi simbol JNI_OnLoad / NativeApp_* tidak ditemukan (library tidak lengkap).";
        g_errorCode = "jni_failed";
        dlclose(handle);
        g_syms = PpssppSymbols{};
        g_loadedLibPath.clear();
        g_state = CoreLifecycleState::Unloaded;
        LOGE("%s", g_lastError.c_str());
        return false;
    }

    g_loadedLibPath = attemptedPath;
    g_lastError.clear();
    g_errorCode.clear();
    if (g_state < CoreLifecycleState::LibraryLoaded) {
        g_state = CoreLifecycleState::LibraryLoaded;
    }
    LOGI("Loaded libppsspp_jni.so (%s) via %s: jniOnLoad=%d nativeAppSymbols=%d",
         kCompiledAbi, attemptedPath.c_str(), g_syms.hasJniOnLoad ? 1 : 0, g_syms.exportedNativeAppCount);
    return true;
}

std::string collectMissingSymbolsJsonLocked() {
    std::string out = "[";
    bool first = true;
    auto check = [&](bool present, const char* name) {
        if (!present) {
            if (!first) out.push_back(',');
            first = false;
            out.push_back('"');
            out += name;
            out.push_back('"');
        }
    };
    check(g_syms.hasJniOnLoad, "JNI_OnLoad");
    check(g_syms.hasNativeAppInit, "NativeApp_init");
    check(g_syms.hasNativeAppPause, "NativeApp_pause");
    check(g_syms.hasNativeAppResume, "NativeApp_resume");
    check(g_syms.hasNativeAppShutdown, "NativeApp_shutdown");
    check(g_syms.hasNativeAppSendMessage, "NativeApp_sendMessage");
    check(g_syms.hasNativeAppKey, "NativeApp_key");
    check(g_syms.hasNativeAppAxis, "NativeApp_axis");
    check(g_syms.hasNativeAppTouch, "NativeApp_touch");
    check(g_syms.hasNativeAppDisplayInit, "NativeApp_displayInit");
    check(g_syms.hasNativeAppDisplayRender, "NativeApp_displayRender");
    check(g_syms.hasNativeAppAudioInit, "NativeApp_audioInit");
    check(g_syms.hasNativeAppAudioShutdown, "NativeApp_audioShutdown");
    out += "]";
    return out;
}

bool hasRequiredJniBridgeLocked() {
    // Require library handle plus real entrypoints (never trust dlopen alone).
    if (g_syms.handle == nullptr) return false;
    const bool hasEntry = g_syms.hasJniOnLoad && g_syms.hasNativeAppInit && g_syms.hasNativeAppShutdown;
    const bool hasLoop = g_syms.hasNativeAppDisplayRender || g_syms.hasNativeAppDisplayInit;
    return hasEntry && (hasLoop || g_syms.exportedNativeAppCount >= 6);
}

std::string buildDiagnosticsJsonLocked() {
    const bool hasVulkan = probeDlopenAvailable("libvulkan.so");
    const bool hasGles3 = probeDlopenAvailable("libGLESv3.so");
    const bool hasAAudio = probeDlopenAvailable("libaaudio.so");
    const bool hasOpenSL = probeDlopenAvailable("libOpenSLES.so");
    const bool libLoaded = (g_syms.handle != nullptr);
    const bool jniReady = libLoaded && hasRequiredJniBridgeLocked();
    const bool rendererAvailable = hasVulkan || hasGles3;
    const bool audioAvailable = hasAAudio || hasOpenSL;
    const bool coreInitialized = (g_state >= CoreLifecycleState::Initialized);
    const bool assetsReady = g_assetsReady || hasReadableAssetsDir(g_assetsDir);
    const bool coreReady = libLoaded && jniReady && assetsReady && coreInitialized && rendererAvailable;
    const std::string missingSymsJson = collectMissingSymbolsJsonLocked();

    std::ostringstream oss;
    oss << "{"
        << "\\"coreReady\\":" << (coreReady ? "true" : "false") << ","
        << "\\"coreState\\":\\"" << (coreReady ? "CORE READY" : "CORE NOT AVAILABLE") << "\\","
        << "\\"coreVersion\\":\\"v1.18.1\\","
        << "\\"compiledAbi\\":\\"" << kCompiledAbi << "\\","
        << "\\"is64Bit\\":" << (kIs64Bit ? "true" : "false") << ","
        << "\\"lifecycleState\\":" << static_cast<int>(g_state) << ","
        << "\\"coreInitialized\\":" << (coreInitialized ? "true" : "false") << ","
        << "\\"nativeCoreInited\\":" << (g_nativeCoreInited ? "true" : "false") << ","
        << "\\"nativeLibLoaded\\":" << (libLoaded ? "true" : "false") << ","
        << "\\"loadedLibPath\\":\\"" << jsonEscape(g_loadedLibPath) << "\\","
        << "\\"jniOnLoadFound\\":" << (g_syms.hasJniOnLoad ? "true" : "false") << ","
        << "\\"jniNativeAppSymbols\\":" << g_syms.exportedNativeAppCount << ","
        << "\\"jniFunctionsReady\\":" << (jniReady ? "true" : "false") << ","
        << "\\"missingJniSymbols\\":" << missingSymsJson << ","
        << "\\"assetsReady\\":" << (assetsReady ? "true" : "false") << ","
        << "\\"assetsDir\\":\\"" << jsonEscape(g_assetsDir) << "\\","
        << "\\"vulkanLibPresent\\":" << (hasVulkan ? "true" : "false") << ","
        << "\\"gles3LibPresent\\":" << (hasGles3 ? "true" : "false") << ","
        << "\\"aaudioLibPresent\\":" << (hasAAudio ? "true" : "false") << ","
        << "\\"openslLibPresent\\":" << (hasOpenSL ? "true" : "false") << ","
        << "\\"rendererReady\\":" << (rendererAvailable ? "true" : "false") << ","
        << "\\"audioReady\\":" << (audioAvailable ? "true" : "false") << ","
        << "\\"activeBackend\\":\\"" << jsonEscape(g_activeBackend) << "\\","
        << "\\"vulkanFallbackActive\\":" << (g_vulkanFallbackActive ? "true" : "false") << ","
        << "\\"activeAudioBackend\\":\\"" << jsonEscape(g_activeAudioBackend) << "\\","
        << "\\"surfaceAttached\\":" << (g_window != nullptr ? "true" : "false") << ","
        << "\\"surfaceWidth\\":" << g_surfaceWidth.load() << ","
        << "\\"surfaceHeight\\":" << g_surfaceHeight.load() << ","
        << "\\"gameLoaded\\":" << (g_gameLoaded ? "true" : "false") << ","
        << "\\"loadedGameFormat\\":\\"" << jsonEscape(g_loadedGameFormat) << "\\","
        << "\\"launchTestPassed\\":" << (g_launchTestPassed ? "true" : "false") << ","
        << "\\"launchTestDetail\\":\\"" << jsonEscape(g_lastLaunchTestDetail) << "\\","
        << "\\"errorCode\\":\\"" << jsonEscape(g_errorCode) << "\\","
        << "\\"lastError\\":\\"" << jsonEscape(g_lastError) << "\\""
        << "}";
    return oss.str();
}

} // namespace

extern "C" JNIEXPORT void JNICALL
Java_com_nexora_system_pshub_PspNativeCore_setNativeLibDir(
    JNIEnv* env,
    jclass /*clazz*/,
    jstring nativeLibDir
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    g_nativeLibDir = jstringToUtf8(env, nativeLibDir);
}

extern "C" JNIEXPORT void JNICALL
Java_com_nexora_system_pshub_PspNativeCore_setApkSourceDir(
    JNIEnv* env,
    jclass /*clazz*/,
    jstring apkSourceDir
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    g_apkSourceDir = jstringToUtf8(env, apkSourceDir);
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_nexora_system_pshub_PspNativeCore_retryLoadLibraryJson(
    JNIEnv* env,
    jclass /*clazz*/,
    jstring nativeLibDir
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    const std::string dir = jstringToUtf8(env, nativeLibDir);
    if (!dir.empty()) {
        g_nativeLibDir = dir;
    }
    if (g_syms.handle == nullptr) {
        g_lastError.clear();
        g_errorCode.clear();
        loadPpssppLibraryLocked();
    }
    return env->NewStringUTF(buildDiagnosticsJsonLocked().c_str());
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_nexora_system_pshub_PspNativeCore_getCoreDiagnosticsJson(JNIEnv* env, jclass /*clazz*/) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_syms.handle == nullptr) {
        loadPpssppLibraryLocked();
    }
    return env->NewStringUTF(buildDiagnosticsJsonLocked().c_str());
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_nexora_system_pshub_PspNativeCore_validateGameFdJson(
    JNIEnv* env,
    jclass /*clazz*/,
    jint gameFd,
    jstring fileNameHint
) {
    std::string hint = jstringToUtf8(env, fileNameHint);
    GameValidationResult res = validateGameFileDescriptor(static_cast<int>(gameFd), hint);
    std::ostringstream oss;
    oss << "{"
        << "\\"valid\\":" << (res.valid ? "true" : "false") << ","
        << "\\"format\\":\\"" << jsonEscape(res.format) << "\\","
        << "\\"sizeBytes\\":" << res.sizeBytes << ","
        << "\\"error\\":\\"" << jsonEscape(res.error) << "\\""
        << "}";
    return env->NewStringUTF(oss.str().c_str());
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_initializeEmulator(
    JNIEnv* env,
    jclass clazz,
    jstring dataDir,
    jstring assetsDir,
    jstring requestedAbi,
    jboolean preferVulkan,
    jint width,
    jint height
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    const std::string reqAbi = jstringToUtf8(env, requestedAbi);
    if (!reqAbi.empty() && reqAbi != kCompiledAbi) {
        g_errorCode = "abi_mismatch";
        g_lastError = "ABI mismatch: proses meminta " + reqAbi + " tetapi native library dikompilasi untuk " + kCompiledAbi;
        return JNI_FALSE;
    }

    if (!loadPpssppLibraryLocked()) {
        return JNI_FALSE;
    }

    g_dataDir = jstringToUtf8(env, dataDir);
    g_assetsDir = jstringToUtf8(env, assetsDir);
    g_assetsReady = hasReadableAssetsDir(g_assetsDir);
    if (!g_assetsReady) {
        g_errorCode = "assets_missing";
        g_lastError = "Assets PPSSPP belum diekstrak atau file wajib tidak terbaca di " +
                      (g_assetsDir.empty() ? std::string("<kosong>") : g_assetsDir);
        g_state = CoreLifecycleState::LibraryLoaded;
        LOGW("%s", g_lastError.c_str());
        return JNI_FALSE;
    }

    g_vulkanPreferred.store(preferVulkan == JNI_TRUE);
    if (width > 0) g_surfaceWidth.store(static_cast<int>(width));
    if (height > 0) g_surfaceHeight.store(static_cast<int>(height));

    const bool hasVulkan = probeDlopenAvailable("libvulkan.so");
    const bool hasGles3 = probeDlopenAvailable("libGLESv3.so");
    if (preferVulkan == JNI_TRUE && hasVulkan) {
        g_activeBackend = "Vulkan";
        g_vulkanFallbackActive = false;
    } else if (hasGles3) {
        g_activeBackend = "OpenGL ES 3.0";
        g_vulkanFallbackActive = (preferVulkan == JNI_TRUE);
    } else {
        g_vulkanFallbackActive = false;
        g_errorCode = "renderer_unavailable";
        g_lastError = "Tidak ada backend renderer yang tersedia (libvulkan.so dan libGLESv3.so gagal dimuat).";
        g_state = CoreLifecycleState::LibraryLoaded;
        return JNI_FALSE;
    }

    if (probeDlopenAvailable("libaaudio.so")) {
        g_activeAudioBackend = "AAudio";
    } else if (probeDlopenAvailable("libOpenSLES.so")) {
        g_activeAudioBackend = "OpenSL ES";
    } else {
        g_activeAudioBackend = "Unavailable";
    }

    if (!hasRequiredJniBridgeLocked()) {
        g_errorCode = "jni_failed";
        g_lastError = "Simbol JNI wajib PPSSPP tidak lengkap: " + collectMissingSymbolsJsonLocked();
        g_state = CoreLifecycleState::LibraryLoaded;
        LOGE("%s", g_lastError.c_str());
        return JNI_FALSE;
    }

    // Invoke official PPSSPP NativeApp.init with its exact 13-argument JNI contract once per core init.
    if (!g_nativeCoreInited && g_syms.hasNativeAppInit && g_syms.fnInit != nullptr) {
        using InitFn = void(JNICALL*)(
            JNIEnv*, jclass,
            jstring, jint, jstring, jstring,
            jstring, jstring, jstring,
            jstring, jstring, jstring,
            jstring, jint, jstring
        );
        auto fn = reinterpret_cast<InitFn>(g_syms.fnInit);
        jstring jModel = env->NewStringUTF("NEXORA-Android");
        jstring jLang = env->NewStringUTF("en_US");
        jstring jApk = env->NewStringUTF(g_apkSourceDir.c_str());
        jstring jData = env->NewStringUTF(g_dataDir.c_str());
        jstring jExt = env->NewStringUTF(g_dataDir.c_str());
        jstring jExtFiles = env->NewStringUTF(g_assetsDir.c_str());
        jstring jLibDir = env->NewStringUTF(g_nativeLibDir.c_str());
        jstring jAdditional = env->NewStringUTF("");
        jstring jCache = env->NewStringUTF(g_dataDir.c_str());
        jstring jBuild = env->NewStringUTF("v1.18.1");
        jstring jInstaller = env->NewStringUTF("com.nexora.desktop");
        const bool stringsAllocated =
            jModel && jLang && jApk && jData && jExt && jExtFiles &&
            jLibDir && jAdditional && jCache && jBuild && jInstaller &&
            !env->ExceptionCheck();
        bool initThrew = false;
        if (stringsAllocated) {
            jclass targetClazz = resolveNativeAppClassLocked(env, clazz);
            fn(env, targetClazz, jModel, 0, jLang, jApk, jData, jExt, jExtFiles, jLibDir, jAdditional, jCache, jBuild, 0, jInstaller);
            if (env->ExceptionCheck()) {
                env->ExceptionClear();
                initThrew = true;
            }
        } else if (env->ExceptionCheck()) {
            env->ExceptionClear();
        }
        if (jModel) env->DeleteLocalRef(jModel);
        if (jLang) env->DeleteLocalRef(jLang);
        if (jApk) env->DeleteLocalRef(jApk);
        if (jData) env->DeleteLocalRef(jData);
        if (jExt) env->DeleteLocalRef(jExt);
        if (jExtFiles) env->DeleteLocalRef(jExtFiles);
        if (jLibDir) env->DeleteLocalRef(jLibDir);
        if (jAdditional) env->DeleteLocalRef(jAdditional);
        if (jCache) env->DeleteLocalRef(jCache);
        if (jBuild) env->DeleteLocalRef(jBuild);
        if (jInstaller) env->DeleteLocalRef(jInstaller);
        if (!stringsAllocated) {
            g_errorCode = "core_init_failed";
            g_lastError = "Alokasi string JNI gagal saat menyiapkan parameter NativeApp.init.";
            g_state = CoreLifecycleState::LibraryLoaded;
            LOGE("%s", g_lastError.c_str());
            return JNI_FALSE;
        }
        if (initThrew) {
            g_errorCode = "core_init_failed";
            g_lastError = "NativeApp.init melempar exception JNI saat inisialisasi PPSSPP.";
            g_state = CoreLifecycleState::LibraryLoaded;
            LOGE("%s", g_lastError.c_str());
            return JNI_FALSE;
        }
        g_nativeCoreInited = true;
    }

    g_state = CoreLifecycleState::Initialized;
    g_lastError.clear();
    g_errorCode.clear();
    LOGI("Initialized emulator core: abi=%s backend=%s audio=%s assets=%s nativeInit=%d",
         kCompiledAbi, g_activeBackend.c_str(), g_activeAudioBackend.c_str(), g_assetsDir.c_str(), g_nativeCoreInited ? 1 : 0);
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_attachSurface(
    JNIEnv* env,
    jclass /*clazz*/,
    jobject surface,
    jint width,
    jint height
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_window) {
        ANativeWindow_release(g_window);
        g_window = nullptr;
    }
    if (!surface) {
        g_lastError = "Surface rendering bernilai null.";
        return JNI_FALSE;
    }
    g_window = ANativeWindow_fromSurface(env, surface);
    if (!g_window) {
        g_lastError = "ANativeWindow_fromSurface gagal membuat surface emulator.";
        return JNI_FALSE;
    }
    if (width > 0 && height > 0) {
        ANativeWindow_setBuffersGeometry(g_window, width, height, WINDOW_FORMAT_RGBA_8888);
        g_surfaceWidth.store(static_cast<int>(width));
        g_surfaceHeight.store(static_cast<int>(height));
    }
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_nexora_system_pshub_PspNativeCore_detachSurface(JNIEnv* /*env*/, jclass /*clazz*/) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_window) {
        ANativeWindow_release(g_window);
        g_window = nullptr;
    }
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_loadGame(
    JNIEnv* env,
    jclass clazz,
    jint gameFd,
    jstring uriOrPath,
    jstring formatHint
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_state < CoreLifecycleState::Initialized || g_syms.handle == nullptr) {
        g_lastError = "Emulator core belum diinisialisasi sebelum memuat game.";
        return JNI_FALSE;
    }

    const std::string uri = jstringToUtf8(env, uriOrPath);
    const std::string hint = jstringToUtf8(env, formatHint);
    GameValidationResult val = validateGameFileDescriptor(static_cast<int>(gameFd), hint.empty() ? uri : hint);
    if (!val.valid) {
        g_lastError = val.error;
        return JNI_FALSE;
    }

    g_loadedGameUri = uri;
    g_loadedGameFormat = val.format;

    jclass targetClazz = resolveNativeAppClassLocked(env, clazz);
    bool dispatched = false;
    if (g_syms.hasNativeAppLoadFile && g_syms.fnLoadFile != nullptr) {
        using LoadFileFn = void(JNICALL*)(JNIEnv*, jclass, jstring);
        auto fn = reinterpret_cast<LoadFileFn>(g_syms.fnLoadFile);
        jstring jUri = env->NewStringUTF(uri.c_str());
        if (!jUri || env->ExceptionCheck()) {
            if (env->ExceptionCheck()) env->ExceptionClear();
            if (jUri) env->DeleteLocalRef(jUri);
            g_errorCode = "core_init_failed";
            g_lastError = "Alokasi JNI string gagal saat memanggil NativeApp.loadFile.";
            return JNI_FALSE;
        }
        fn(env, targetClazz, jUri);
        const bool threw = env->ExceptionCheck();
        if (threw) env->ExceptionClear();
        env->DeleteLocalRef(jUri);
        if (threw) {
            g_errorCode = "core_init_failed";
            g_lastError = "NativeApp.loadFile melempar exception JNI saat memuat game.";
            return JNI_FALSE;
        }
        dispatched = true;
    } else if (g_syms.hasNativeAppSendMessage && g_syms.fnSendMessage != nullptr) {
        using SendMsgFn = void(JNICALL*)(JNIEnv*, jclass, jstring, jstring);
        auto fn = reinterpret_cast<SendMsgFn>(g_syms.fnSendMessage);
        jstring jk = env->NewStringUTF("boot");
        jstring jv = env->NewStringUTF(uri.c_str());
        if (jk && jv && !env->ExceptionCheck()) {
            fn(env, targetClazz, jk, jv);
            const bool threw = env->ExceptionCheck();
            if (threw) env->ExceptionClear();
            env->DeleteLocalRef(jk);
            env->DeleteLocalRef(jv);
            if (threw) {
                g_errorCode = "core_init_failed";
                g_lastError = "NativeApp.sendMessage(boot) melempar exception JNI.";
                return JNI_FALSE;
            }
            dispatched = true;
        } else {
            if (env->ExceptionCheck()) env->ExceptionClear();
            if (jk) env->DeleteLocalRef(jk);
            if (jv) env->DeleteLocalRef(jv);
        }
    }

    if (!dispatched) {
        g_errorCode = "jni_failed";
        g_lastError = "Tidak ada simbol NativeApp.loadFile maupun NativeApp.sendMessage untuk memuat game.";
        return JNI_FALSE;
    }

    g_gameLoaded = true;
    g_state = CoreLifecycleState::GameLoaded;
    g_lastError.clear();
    g_errorCode.clear();
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_startEmulation(JNIEnv* env, jclass clazz) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_syms.handle == nullptr || g_state < CoreLifecycleState::GameLoaded) {
        g_lastError = "Tidak dapat memulai emulasi: core native atau file game belum dimuat.";
        return JNI_FALSE;
    }
    if (g_window == nullptr) {
        g_lastError = "Tidak dapat memulai emulasi: SurfaceView rendering belum terpasang.";
        return JNI_FALSE;
    }
    jclass targetClazz = resolveNativeAppClassLocked(env, clazz);
    if (g_syms.hasNativeAppAudioInit && g_syms.fnAudioInit != nullptr && g_audioEnabled.load()) {
        using AudioInitFn = void(JNICALL*)(JNIEnv*, jclass);
        reinterpret_cast<AudioInitFn>(g_syms.fnAudioInit)(env, targetClazz);
        if (env->ExceptionCheck()) env->ExceptionClear();
    }
    if (g_syms.hasNativeAppDisplayInit && g_syms.fnDisplayInit != nullptr) {
        using DisplayInitFn = void(JNICALL*)(JNIEnv*, jclass);
        reinterpret_cast<DisplayInitFn>(g_syms.fnDisplayInit)(env, targetClazz);
        if (env->ExceptionCheck()) {
            env->ExceptionClear();
            g_lastError = "NativeApp.displayInit melempar exception JNI.";
            return JNI_FALSE;
        }
    }
    g_state = CoreLifecycleState::Running;
    g_lastError.clear();
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_stepFrame(JNIEnv* env, jclass clazz) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_state != CoreLifecycleState::Running || g_syms.handle == nullptr || g_window == nullptr) {
        return JNI_FALSE;
    }
    if (g_syms.hasNativeAppDisplayRender && g_syms.fnDisplayRender != nullptr) {
        using DisplayRenderFn = void(JNICALL*)(JNIEnv*, jclass);
        reinterpret_cast<DisplayRenderFn>(g_syms.fnDisplayRender)(env, resolveNativeAppClassLocked(env, clazz));
        if (env->ExceptionCheck()) {
            env->ExceptionClear();
            g_lastError = "NativeApp.displayRender melempar exception JNI.";
            return JNI_FALSE;
        }
        return JNI_TRUE;
    }
    return JNI_FALSE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_nexora_system_pshub_PspNativeCore_pauseEmulation(JNIEnv* env, jclass clazz) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_state == CoreLifecycleState::Running) {
        if (g_syms.hasNativeAppPause && g_syms.fnPause != nullptr) {
            using PauseFn = void(JNICALL*)(JNIEnv*, jclass);
            reinterpret_cast<PauseFn>(g_syms.fnPause)(env, resolveNativeAppClassLocked(env, clazz));
            if (env->ExceptionCheck()) env->ExceptionClear();
        }
        g_state = CoreLifecycleState::Paused;
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_nexora_system_pshub_PspNativeCore_resumeEmulation(JNIEnv* env, jclass clazz) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_state == CoreLifecycleState::Paused) {
        if (g_syms.hasNativeAppResume && g_syms.fnResume != nullptr) {
            using ResumeFn = void(JNICALL*)(JNIEnv*, jclass);
            reinterpret_cast<ResumeFn>(g_syms.fnResume)(env, resolveNativeAppClassLocked(env, clazz));
            if (env->ExceptionCheck()) env->ExceptionClear();
        }
        g_state = CoreLifecycleState::Running;
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_nexora_system_pshub_PspNativeCore_stopEmulation(JNIEnv* env, jclass clazz) {
    std::lock_guard<std::mutex> lock(g_mutex);
    jclass targetClazz = resolveNativeAppClassLocked(env, clazz);
    if (g_syms.handle != nullptr) {
        if (g_syms.hasNativeAppAudioShutdown && g_syms.fnAudioShutdown != nullptr) {
            using AudioShutdownFn = void(JNICALL*)(JNIEnv*, jclass);
            reinterpret_cast<AudioShutdownFn>(g_syms.fnAudioShutdown)(env, targetClazz);
            if (env->ExceptionCheck()) env->ExceptionClear();
        }
        if (g_syms.hasNativeAppShutdown && g_syms.fnShutdown != nullptr) {
            using ShutdownFn = void(JNICALL*)(JNIEnv*, jclass);
            reinterpret_cast<ShutdownFn>(g_syms.fnShutdown)(env, targetClazz);
            if (env->ExceptionCheck()) env->ExceptionClear();
        }
    }
    releaseNativeAppClassLocked(env);
    g_loadedGameUri.clear();
    g_loadedGameFormat.clear();
    g_gameLoaded = false;
    g_nativeCoreInited = false;
    g_state = (g_syms.handle != nullptr) ? CoreLifecycleState::Stopped : CoreLifecycleState::Unloaded;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_resetEmulator(JNIEnv* env, jclass clazz) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_syms.handle == nullptr || g_state < CoreLifecycleState::Initialized) {
        g_lastError = "Reset gagal: emulator core belum diinisialisasi.";
        return JNI_FALSE;
    }
    if (g_syms.hasNativeAppSendMessage && g_syms.fnSendMessage != nullptr) {
        using SendMsgFn = void(JNICALL*)(JNIEnv*, jclass, jstring, jstring);
        auto fn = reinterpret_cast<SendMsgFn>(g_syms.fnSendMessage);
        jstring jk = env->NewStringUTF("core_reset");
        jstring jv = env->NewStringUTF("");
        if (!jk || !jv || env->ExceptionCheck()) {
            if (env->ExceptionCheck()) env->ExceptionClear();
            if (jk) env->DeleteLocalRef(jk);
            if (jv) env->DeleteLocalRef(jv);
            g_lastError = "Alokasi string JNI gagal saat reset emulator.";
            return JNI_FALSE;
        }
        fn(env, resolveNativeAppClassLocked(env, clazz), jk, jv);
        const bool threw = env->ExceptionCheck();
        if (threw) env->ExceptionClear();
        env->DeleteLocalRef(jk);
        env->DeleteLocalRef(jv);
        if (threw) {
            g_lastError = "NativeApp.sendMessage(core_reset) melempar exception JNI.";
            return JNI_FALSE;
        }
        if (g_gameLoaded) {
            g_state = CoreLifecycleState::Running;
        }
        g_lastError.clear();
        return JNI_TRUE;
    }
    g_lastError = "Reset membutuhkan simbol NativeApp.sendMessage di libppsspp_jni.so.";
    return JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_sendTouchInput(
    JNIEnv* env,
    jclass clazz,
    jfloat x,
    jfloat y,
    jint data,
    jint pointerId
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_syms.handle == nullptr || !g_syms.hasNativeAppTouch || g_syms.fnTouch == nullptr) {
        return JNI_FALSE;
    }
    using TouchFn = jboolean(JNICALL*)(JNIEnv*, jclass, jfloat, jfloat, jint, jint);
    auto fn = reinterpret_cast<TouchFn>(g_syms.fnTouch);
    const jboolean handled = fn(env, resolveNativeAppClassLocked(env, clazz), x, y, data, pointerId);
    if (env->ExceptionCheck()) {
        env->ExceptionClear();
        return JNI_FALSE;
    }
    return handled;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_nexora_system_pshub_PspNativeCore_runLaunchTestJson(JNIEnv* env, jclass /*clazz*/) {
    std::lock_guard<std::mutex> lock(g_mutex);
    const bool libLoaded = (g_syms.handle != nullptr);
    const bool jniReady = libLoaded && hasRequiredJniBridgeLocked();
    const bool assetsReady = g_assetsReady || hasReadableAssetsDir(g_assetsDir);
    const bool rendererReady = probeDlopenAvailable("libvulkan.so") || probeDlopenAvailable("libGLESv3.so");
    const bool audioReady = probeDlopenAvailable("libaaudio.so") || probeDlopenAvailable("libOpenSLES.so");
    const bool coreInit = (g_state >= CoreLifecycleState::Initialized) && g_nativeCoreInited;
    const bool passed = libLoaded && jniReady && assetsReady && rendererReady && coreInit;

    g_launchTestPassed = passed;
    if (passed) {
        g_lastLaunchTestDetail = g_gameLoaded
            ? "Launch self-test PASS: libppsspp_jni.so, JNI bridge, assets, renderer, core init, dan game aktif terverifikasi."
            : "Launch self-test PASS: core siap menerima file ISO/CSO/PBP.";
    } else {
        g_lastLaunchTestDetail = "Launch self-test FAIL: lib=" + std::string(libLoaded ? "OK" : "MISSING") +
            " jni=" + std::string(jniReady ? "OK" : "MISSING") +
            " assets=" + std::string(assetsReady ? "OK" : "MISSING") +
            " renderer=" + std::string(rendererReady ? "OK" : "MISSING") +
            " coreInit=" + std::string(coreInit ? "OK" : "MISSING") +
            " audio=" + std::string(audioReady ? "OK" : "MISSING");
    }

    std::ostringstream oss;
    oss << "{"
        << "\\"ok\\":" << (passed ? "true" : "false") << ","
        << "\\"launchTestPassed\\":" << (passed ? "true" : "false") << ","
        << "\\"nativeLibLoaded\\":" << (libLoaded ? "true" : "false") << ","
        << "\\"jniFunctionsReady\\":" << (jniReady ? "true" : "false") << ","
        << "\\"assetsReady\\":" << (assetsReady ? "true" : "false") << ","
        << "\\"rendererReady\\":" << (rendererReady ? "true" : "false") << ","
        << "\\"audioReady\\":" << (audioReady ? "true" : "false") << ","
        << "\\"coreInitialized\\":" << (coreInit ? "true" : "false") << ","
        << "\\"gameLoaded\\":" << (g_gameLoaded ? "true" : "false") << ","
        << "\\"missingJniSymbols\\":" << collectMissingSymbolsJsonLocked() << ","
        << "\\"detail\\":\\"" << jsonEscape(g_lastLaunchTestDetail) << "\\""
        << "}";
    return env->NewStringUTF(oss.str().c_str());
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_setGraphicsSettings(
    JNIEnv* env,
    jclass clazz,
    jstring backend,
    jint resolutionScale,
    jint frameskip,
    jboolean autoFrameskip,
    jboolean vsync,
    jboolean bufferedRendering,
    jint textureFiltering,
    jint anisotropicLevel,
    jint textureScaleLevel,
    jboolean showFps
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    const std::string reqBackend = jstringToUtf8(env, backend);
    const bool hasVulkan = probeDlopenAvailable("libvulkan.so");
    g_vulkanPreferred.store(reqBackend == "Vulkan" && hasVulkan);
    g_activeBackend = (reqBackend == "Vulkan" && hasVulkan) ? "Vulkan" : "OpenGL ES 3.0";
    g_resolutionScale.store(std::clamp(static_cast<int>(resolutionScale), 1, 4));

    if (g_syms.hasNativeAppSendMessage && g_syms.fnSendMessage != nullptr) {
        using SendMsgFn = void(JNICALL*)(JNIEnv*, jclass, jstring, jstring);
        auto fn = reinterpret_cast<SendMsgFn>(g_syms.fnSendMessage);
        jclass targetClazz = resolveNativeAppClassLocked(env, clazz);
        auto emit = [&](const char* k, const std::string& v) {
            jstring jk = env->NewStringUTF(k);
            jstring jv = env->NewStringUTF(v.c_str());
            if (jk && jv && !env->ExceptionCheck()) {
                fn(env, targetClazz, jk, jv);
            }
            if (env->ExceptionCheck()) env->ExceptionClear();
            if (jk) env->DeleteLocalRef(jk);
            if (jv) env->DeleteLocalRef(jv);
        };
        emit("config_backend", g_activeBackend);
        emit("config_resolution", std::to_string(g_resolutionScale.load()));
        emit("config_frameskip", std::to_string(static_cast<int>(frameskip)));
        emit("config_auto_frameskip", autoFrameskip ? "1" : "0");
        emit("config_vsync", vsync ? "1" : "0");
        emit("config_buffered", bufferedRendering ? "1" : "0");
        emit("config_tex_filter", std::to_string(static_cast<int>(textureFiltering)));
        emit("config_aniso", std::to_string(static_cast<int>(anisotropicLevel)));
        emit("config_tex_scale", std::to_string(static_cast<int>(textureScaleLevel)));
        emit("config_show_fps", showFps ? "1" : "0");
    }
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_setAudioSettings(
    JNIEnv* env,
    jclass clazz,
    jboolean enabled,
    jint volumePct,
    jstring backend,
    jstring latency
) {
    std::lock_guard<std::mutex> lock(g_mutex);
    g_audioEnabled.store(enabled == JNI_TRUE);
    g_audioVolumePct.store(std::clamp(static_cast<int>(volumePct), 0, 100));
    const std::string reqBackend = jstringToUtf8(env, backend);
    const std::string reqLatency = jstringToUtf8(env, latency);
    if (!reqBackend.empty() && reqBackend != "Auto") {
        g_activeAudioBackend = reqBackend;
    }

    if (g_syms.hasNativeAppSendMessage && g_syms.fnSendMessage != nullptr) {
        using SendMsgFn = void(JNICALL*)(JNIEnv*, jclass, jstring, jstring);
        auto fn = reinterpret_cast<SendMsgFn>(g_syms.fnSendMessage);
        jstring jk = env->NewStringUTF("config_audio");
        std::string payload = std::string(enabled ? "1" : "0") + "," +
                              std::to_string(g_audioVolumePct.load()) + "," +
                              reqBackend + "," + reqLatency;
        jstring jv = env->NewStringUTF(payload.c_str());
        if (jk && jv && !env->ExceptionCheck()) {
            fn(env, resolveNativeAppClassLocked(env, clazz), jk, jv);
        }
        if (env->ExceptionCheck()) env->ExceptionClear();
        if (jk) env->DeleteLocalRef(jk);
        if (jv) env->DeleteLocalRef(jv);
    }
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_setControllerInput(
    JNIEnv* env,
    jclass clazz,
    jint buttonMask,
    jfloat analogX,
    jfloat analogY,
    jint deviceId
) {
    const int prevMask = g_buttonMask.exchange(static_cast<int>(buttonMask));
    g_analogX.store(std::clamp(static_cast<float>(analogX), -1.0f, 1.0f));
    g_analogY.store(std::clamp(static_cast<float>(analogY), -1.0f, 1.0f));

    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_syms.handle == nullptr) return JNI_FALSE;
    jclass targetClazz = resolveNativeAppClassLocked(env, clazz);

    if (g_syms.hasNativeAppKey && g_syms.fnKey != nullptr && prevMask != static_cast<int>(buttonMask)) {
        using KeyFn = jboolean(JNICALL*)(JNIEnv*, jclass, jint, jint, jboolean);
        auto fn = reinterpret_cast<KeyFn>(g_syms.fnKey);
        const int changed = prevMask ^ static_cast<int>(buttonMask);
        for (int bit = 0; bit < 16; ++bit) {
            if (changed & (1 << bit)) {
                const jboolean down = (buttonMask & (1 << bit)) ? JNI_TRUE : JNI_FALSE;
                fn(env, targetClazz, deviceId, bit + 1, down);
                if (env->ExceptionCheck()) env->ExceptionClear();
            }
        }
    }
    if (g_syms.hasNativeAppAxis && g_syms.fnAxis != nullptr) {
        using AxisFn = jboolean(JNICALL*)(JNIEnv*, jclass, jint, jint, jfloat);
        auto fn = reinterpret_cast<AxisFn>(g_syms.fnAxis);
        fn(env, targetClazz, deviceId, 0, g_analogX.load());
        fn(env, targetClazz, deviceId, 1, g_analogY.load());
        if (env->ExceptionCheck()) env->ExceptionClear();
    }
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_saveState(JNIEnv* env, jclass clazz, jint slot) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_syms.handle == nullptr || g_state < CoreLifecycleState::GameLoaded) {
        g_lastError = "Save state gagal: emulator atau game belum aktif.";
        return JNI_FALSE;
    }
    const int safeSlot = std::clamp(static_cast<int>(slot), 0, 4);
    g_activeSlot.store(safeSlot);
    if (g_syms.hasNativeAppSendMessage && g_syms.fnSendMessage != nullptr) {
        using SendMsgFn = void(JNICALL*)(JNIEnv*, jclass, jstring, jstring);
        auto fn = reinterpret_cast<SendMsgFn>(g_syms.fnSendMessage);
        jstring jk = env->NewStringUTF("savestate_save");
        jstring jv = env->NewStringUTF(std::to_string(safeSlot).c_str());
        if (!jk || !jv || env->ExceptionCheck()) {
            if (env->ExceptionCheck()) env->ExceptionClear();
            if (jk) env->DeleteLocalRef(jk);
            if (jv) env->DeleteLocalRef(jv);
            g_lastError = "Alokasi string JNI gagal saat menyimpan save state.";
            return JNI_FALSE;
        }
        fn(env, resolveNativeAppClassLocked(env, clazz), jk, jv);
        const bool threw = env->ExceptionCheck();
        if (threw) env->ExceptionClear();
        env->DeleteLocalRef(jk);
        env->DeleteLocalRef(jv);
        if (threw) {
            g_lastError = "NativeApp.sendMessage(savestate_save) melempar exception JNI.";
            return JNI_FALSE;
        }
        return JNI_TRUE;
    }
    g_lastError = "Save state membutuhkan simbol NativeApp.sendMessage di libppsspp_jni.so.";
    return JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_system_pshub_PspNativeCore_loadState(JNIEnv* env, jclass clazz, jint slot) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_syms.handle == nullptr || g_state < CoreLifecycleState::GameLoaded) {
        g_lastError = "Load state gagal: emulator atau game belum aktif.";
        return JNI_FALSE;
    }
    const int safeSlot = std::clamp(static_cast<int>(slot), 0, 4);
    g_activeSlot.store(safeSlot);
    if (g_syms.hasNativeAppSendMessage && g_syms.fnSendMessage != nullptr) {
        using SendMsgFn = void(JNICALL*)(JNIEnv*, jclass, jstring, jstring);
        auto fn = reinterpret_cast<SendMsgFn>(g_syms.fnSendMessage);
        jstring jk = env->NewStringUTF("savestate_load");
        jstring jv = env->NewStringUTF(std::to_string(safeSlot).c_str());
        if (!jk || !jv || env->ExceptionCheck()) {
            if (env->ExceptionCheck()) env->ExceptionClear();
            if (jk) env->DeleteLocalRef(jk);
            if (jv) env->DeleteLocalRef(jv);
            g_lastError = "Alokasi string JNI gagal saat memuat save state.";
            return JNI_FALSE;
        }
        fn(env, resolveNativeAppClassLocked(env, clazz), jk, jv);
        const bool threw = env->ExceptionCheck();
        if (threw) env->ExceptionClear();
        env->DeleteLocalRef(jk);
        env->DeleteLocalRef(jv);
        if (threw) {
            g_lastError = "NativeApp.sendMessage(savestate_load) melempar exception JNI.";
            return JNI_FALSE;
        }
        return JNI_TRUE;
    }
    g_lastError = "Load state membutuhkan simbol NativeApp.sendMessage di libppsspp_jni.so.";
    return JNI_FALSE;
}
`,
  },
  {
    path: 'app/src/main/java/org/ppsspp/ppsspp/NativeApp.java',
    module: ':app',
    language: 'java',
    description:
      'Binding Java JNI resmi yang kompatibel dengan simbol org.ppsspp.ppsspp.NativeApp pada libppsspp_jni.so (GPL-2.0-or-later) agar Gradle selalu terkompilasi bersih tanpa dependensi res/ PPSSPP eksternal.',
    content: `package org.ppsspp.ppsspp;

/**
 * Kontrak JNI minimal untuk libppsspp_jni.so (PPSSPP, GPL-2.0-or-later).
 * Method native hanya dipanggil setelah PspNativeBridge memverifikasi
 * bahwa libppsspp_jni.so sesuai ABI berhasil dimuat.
 */
public final class NativeApp {
    public static final int DEVICE_ID_PAD_0 = 10;

    private NativeApp() {}

    public static native String queryConfig(String queryName);
    public static native void init(
        String model,
        int deviceType,
        String languageRegion,
        String apkPath,
        String dataDir,
        String externalStorageDir,
        String extFilesDir,
        String nativeLibDir,
        String additionalStorageDirs,
        String cacheDir,
        String buildVersion,
        int boardType,
        String installerName
    );
    public static native void audioInit();
    public static native void audioShutdown();
    public static native void resume();
    public static native void pause();
    public static native void shutdown();
    public static native void sendMessage(String msg, String value);
    public static native boolean key(int deviceId, int key, boolean isDown);
    public static native boolean axis(int deviceId, int axisId, float value);
    public static native boolean touch(float x, float y, int data, int pointerId);
    public static native void loadFile(String uri);
    public static native void displayInit();
    public static native void displayRender();
    public static native void backbufferResize(int bufWidth, int bufHeight, int format);
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspNativeCore.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Deklarasi Kotlin external fun JNI yang terhubung langsung ke core/native/src/main/cpp/nexora_psp_jni.cpp di libnexora_native.so.',
    content: `package com.nexora.system.pshub

import android.view.Surface

/**
 * Antarmuka JNI nyata ke core/native/src/main/cpp/nexora_psp_jni.cpp.
 * Seluruh pemanggilan diikat ke libnexora_native.so sesuai ABI perangkat.
 */
object PspNativeCore {
    @Volatile
    private var nativeBridgeLoaded = false

    @Volatile
    private var nativeBridgeError: String? = null

    @Synchronized
    fun ensureBridgeLoaded(forceRetry: Boolean = false): Boolean {
        if (nativeBridgeLoaded && !forceRetry) return true
        return try {
            // libnexora_native.so links against c++_shared; preload safely when bundled.
            runCatching { System.loadLibrary("c++_shared") }
            System.loadLibrary("nexora_native")
            nativeBridgeLoaded = true
            nativeBridgeError = null
            true
        } catch (err: UnsatisfiedLinkError) {
            nativeBridgeLoaded = false
            nativeBridgeError = err.message ?: "libnexora_native.so gagal dimuat."
            false
        } catch (err: SecurityException) {
            nativeBridgeLoaded = false
            nativeBridgeError = err.message ?: "Izin pemuatan libnexora_native.so ditolak."
            false
        }
    }

    fun getBridgeLoadError(): String? = nativeBridgeError

    @JvmStatic
    external fun setNativeLibDir(nativeLibDir: String)

    @JvmStatic
    external fun setApkSourceDir(apkSourceDir: String)

    @JvmStatic
    external fun retryLoadLibraryJson(nativeLibDir: String): String

    @JvmStatic
    external fun getCoreDiagnosticsJson(): String

    @JvmStatic
    external fun validateGameFdJson(gameFd: Int, fileNameHint: String): String

    @JvmStatic
    external fun initializeEmulator(
        dataDir: String,
        assetsDir: String,
        requestedAbi: String,
        preferVulkan: Boolean,
        width: Int,
        height: Int,
    ): Boolean

    @JvmStatic
    external fun attachSurface(surface: Surface, width: Int, height: Int): Boolean

    @JvmStatic
    external fun detachSurface()

    @JvmStatic
    external fun loadGame(gameFd: Int, uriOrPath: String, formatHint: String): Boolean

    @JvmStatic
    external fun startEmulation(): Boolean

    @JvmStatic
    external fun stepFrame(): Boolean

    @JvmStatic
    external fun pauseEmulation()

    @JvmStatic
    external fun resumeEmulation()

    @JvmStatic
    external fun stopEmulation()

    @JvmStatic
    external fun resetEmulator(): Boolean

    @JvmStatic
    external fun sendTouchInput(
        x: Float,
        y: Float,
        data: Int,
        pointerId: Int,
    ): Boolean

    @JvmStatic
    external fun runLaunchTestJson(): String

    @JvmStatic
    external fun setGraphicsSettings(
        backend: String,
        resolutionScale: Int,
        frameskip: Int,
        autoFrameskip: Boolean,
        vsync: Boolean,
        bufferedRendering: Boolean,
        textureFiltering: Int,
        anisotropicLevel: Int,
        textureScaleLevel: Int,
        showFps: Boolean,
    ): Boolean

    @JvmStatic
    external fun setAudioSettings(
        enabled: Boolean,
        volumePct: Int,
        backend: String,
        latency: String,
    ): Boolean

    @JvmStatic
    external fun setControllerInput(
        buttonMask: Int,
        analogX: Float,
        analogY: Float,
        deviceId: Int,
    ): Boolean

    @JvmStatic
    external fun saveState(slot: Int): Boolean

    @JvmStatic
    external fun loadState(slot: Int): Boolean
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspGameValidator.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Validator file ISO/CSO/PBP/ELF berbasis Android SAF (ContentResolver.openFileDescriptor) tanpa path langsung agar file corrupt atau non-PSP ditolak sebelum emulasi.',
    content: `package com.nexora.system.pshub

import android.content.Context
import android.net.Uri
import org.json.JSONObject
import java.io.FileInputStream
import java.util.Locale

data class PspGameValidation(
    val valid: Boolean,
    val format: String,
    val sizeBytes: Long,
    val error: String?,
)

object PspGameValidator {
    fun validateUri(context: Context, uri: Uri, fileNameHint: String = ""): PspGameValidation {
        val scheme = uri.scheme?.lowercase(Locale.ROOT).orEmpty()
        if (scheme != "content" && scheme != "file") {
            return PspGameValidation(
                valid = false,
                format = "UNKNOWN",
                sizeBytes = 0L,
                error = "Gunakan file game yang dipilih melalui Android SAF (content://)."
            )
        }

        val pfd = runCatching {
            context.contentResolver.openFileDescriptor(uri, "r")
        }.getOrElse { err ->
            return PspGameValidation(
                valid = false,
                format = "UNKNOWN",
                sizeBytes = 0L,
                error = "Izin baca SAF ditolak atau file tidak ditemukan: \${err.message ?: "SecurityException"}"
            )
        } ?: return PspGameValidation(
            valid = false,
            format = "UNKNOWN",
            sizeBytes = 0L,
            error = "ContentResolver tidak dapat membuka file game."
        )

        return pfd.use { descriptor ->
            if (PspNativeCore.ensureBridgeLoaded()) {
                val rawJson = runCatching {
                    PspNativeCore.validateGameFdJson(descriptor.fd, fileNameHint.ifEmpty { uri.toString() })
                }.getOrNull()
                if (!rawJson.isNullOrBlank()) {
                    val obj = runCatching { JSONObject(rawJson) }.getOrNull()
                    if (obj != null) {
                        return@use PspGameValidation(
                            valid = obj.optBoolean("valid", false),
                            format = obj.optString("format", "UNKNOWN"),
                            sizeBytes = obj.optLong("sizeBytes", 0L),
                            error = obj.optString("error").takeIf { it.isNotBlank() }
                        )
                    }
                }
            }

            // Pure Kotlin SAF stream fallback when native validator bridge is unavailable
            validateStreamFallback(descriptor.statSize, descriptor, fileNameHint)
        }
    }

    private fun validateStreamFallback(
        statSize: Long,
        descriptor: android.os.ParcelFileDescriptor,
        fileNameHint: String,
    ): PspGameValidation {
        if (statSize <= 0L) {
            return PspGameValidation(false, "UNKNOWN", 0L, "Ukuran file game kosong.")
        }
        return runCatching {
            FileInputStream(descriptor.fileDescriptor).use { fis ->
                val header = ByteArray(24)
                val readHead = fis.read(header)
                if (readHead < 4) {
                    return PspGameValidation(false, "UNKNOWN", statSize, "Header file terlalu pendek.")
                }
                if (header[0] == 'C'.code.toByte() && header[1] == 'I'.code.toByte() &&
                    header[2] == 'S'.code.toByte() && header[3] == 'O'.code.toByte()
                ) {
                    return PspGameValidation(true, "CSO", statSize, null)
                }
                if (header[0] == 0.toByte() && header[1] == 'P'.code.toByte() &&
                    header[2] == 'B'.code.toByte() && header[3] == 'P'.code.toByte()
                ) {
                    return PspGameValidation(true, "PBP", statSize, null)
                }
                if (header[0] == 0x7f.toByte() && header[1] == 'E'.code.toByte() &&
                    header[2] == 'L'.code.toByte() && header[3] == 'F'.code.toByte()
                ) {
                    return PspGameValidation(true, "ELF", statSize, null)
                }
                if (statSize >= 0x8800L) {
                    fis.channel.position(0x8000L)
                    val pvd = ByteArray(48)
                    val n = fis.read(pvd)
                    if (n >= 40 && pvd[0] == 0x01.toByte() &&
                        String(pvd, 1, 5, Charsets.ISO_8859_1) == "CD001"
                    ) {
                        val sysId = String(pvd, 8, 32, Charsets.ISO_8859_1)
                        val lowerHint = fileNameHint.lowercase(Locale.ROOT)
                        if (sysId.contains("PSP GAME") || lowerHint.endsWith(".iso")) {
                            return PspGameValidation(true, "ISO", statSize, null)
                        }
                        return PspGameValidation(false, "ISO", statSize, "File ISO9660 bukan disc UMD PSP GAME.")
                    }
                }
                PspGameValidation(
                    false,
                    "UNKNOWN",
                    statSize,
                    "Header file tidak valid sebagai ISO9660 PSP, CSO, PBP, atau ELF."
                )
            }
        }.getOrElse { err ->
            PspGameValidation(false, "UNKNOWN", statSize, "Gagal membaca file game: \${err.message ?: "I/O error"}")
        }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspAssetsManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Audit, validasi file wajib, pengecekan izin baca, dan ekstraksi atomik assets resmi PPSSPP (GPL-2.0-or-later) dari APK assets/ppsspp/ ke filesDir/ppsspp/assets/.',
    content: `package com.nexora.system.pshub

import android.content.Context
import android.content.res.AssetManager
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest

/**
 * Mengelola pemeriksaan, validasi integritas SHA-256, & ekstraksi aman assets resmi PPSSPP
 * dari APK ke filesDir/ppsspp/assets/. Repair HANYA menyentuh folder assets/ dan tidak
 * pernah menghapus data pengguna di filesDir/ppsspp/PSP/ (SAVEDATA / PPSSPP_STATE / SYSTEM).
 */
object PspAssetsManager {
    const val APK_ASSETS_ROOT = "ppsspp"
    const val MANIFEST_FILE = "nexora_ppsspp_manifest.json"
    private const val EXTRACT_MARKER = ".nexora_extracted_version"

    // File wajib minimal dari distribusi resmi hrydgard/ppsspp/assets/ (v1.18.1)
    val REQUIRED_ASSET_FILES = listOf(
        "LICENSE.TXT",
        "ppge_atlas.zim",
        "ui_atlas.zim",
        "compat.ini",
    )

    data class AssetFileReport(
        val name: String,
        val inApk: Boolean,
        val extracted: Boolean,
        val readable: Boolean,
        val sizeBytes: Long,
        val sha256Match: Boolean,
        val status: String, // "ok" | "warning" | "error"
        val note: String,
    )

    data class AssetsStatus(
        val apkAssetsPresent: Boolean,
        val extracted: Boolean,
        val extractPath: String?,
        val missingFiles: List<String>,
        val extractedFileCount: Int,
        val manifestVersion: String?,
        val error: String?,
        val files: List<AssetFileReport> = emptyList(),
    )

    fun getExtractDir(context: Context): File {
        val dir = File(context.filesDir, "ppsspp/assets")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    private fun readManifestObject(assets: AssetManager): JSONObject? {
        return runCatching {
            assets.open("$APK_ASSETS_ROOT/$MANIFEST_FILE").bufferedReader().use { reader ->
                JSONObject(reader.readText())
            }
        }.getOrNull()
    }

    private fun readApkManifestVersion(assets: AssetManager): String? {
        val obj = readManifestObject(assets) ?: return null
        return obj.optString("pinnedRef").takeIf { it.isNotBlank() }
            ?: obj.optString("commit").takeIf { it.isNotBlank() }
    }

    private fun readExpectedSha256Map(assets: AssetManager): Map<String, String> {
        val obj = readManifestObject(assets) ?: return emptyMap()
        val req = obj.optJSONObject("requiredAssets") ?: return emptyMap()
        val map = mutableMapOf<String, String>()
        val keys = req.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val v = req.optString(k).lowercase().trim()
            if (v.length == 64) map[k] = v
        }
        return map
    }

    private fun readExpectedSizeMap(assets: AssetManager): Map<String, Long> {
        val obj = readManifestObject(assets) ?: return emptyMap()
        val sizes = obj.optJSONObject("requiredAssetSizes") ?: return emptyMap()
        val map = mutableMapOf<String, Long>()
        val keys = sizes.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val v = sizes.optLong(k, -1L)
            if (v > 0L) map[k] = v
        }
        return map
    }

    private fun sha256Hex(file: File): String? {
        return runCatching {
            val digest = MessageDigest.getInstance("SHA-256")
            FileInputStream(file).use { fis ->
                val buf = ByteArray(16 * 1024)
                while (true) {
                    val r = fis.read(buf)
                    if (r <= 0) break
                    digest.update(buf, 0, r)
                }
            }
            digest.digest().joinToString("") { "%02x".format(it) }
        }.getOrNull()
    }

    private fun isSafeChildName(name: String): Boolean {
        return name.isNotBlank() &&
            name != "." &&
            name != ".." &&
            !name.contains('/') &&
            !name.contains('\\\\') &&
            !name.contains('\\u0000')
    }

    private fun ensureConfinedChild(rootDir: File, childName: String): File {
        if (!isSafeChildName(childName)) {
            throw IOException("Nama file aset tidak aman ditolak: $childName")
        }
        val rootCanonical = rootDir.canonicalFile
        val candidate = File(rootDir, childName).canonicalFile
        val prefix = rootCanonical.path.trimEnd(File.separatorChar) + File.separatorChar
        if (!candidate.path.startsWith(prefix)) {
            throw IOException("Path traversal aset ditolak: $childName")
        }
        return candidate
    }

    private fun assetExistsAndNonEmptyInApk(assets: AssetManager, assetPath: String): Boolean {
        return runCatching {
            assets.open(assetPath).use { stream ->
                stream.read() >= 0
            }
        }.getOrDefault(false)
    }

    private fun findMissingInApk(assets: AssetManager): Pair<Boolean, List<String>> {
        val topLevel = runCatching { assets.list(APK_ASSETS_ROOT)?.toSet().orEmpty() }
            .getOrDefault(emptySet())
        if (topLevel.isEmpty()) {
            return false to REQUIRED_ASSET_FILES
        }
        val missing = REQUIRED_ASSET_FILES.filter { required ->
            if (required !in topLevel) return@filter true
            !assetExistsAndNonEmptyInApk(assets, "$APK_ASSETS_ROOT/$required")
        }
        return true to missing
    }

    private fun countReadableFiles(dir: File): Int {
        if (!dir.isDirectory || !dir.canRead()) return 0
        return dir.walkTopDown()
            .filter { it.isFile && it.name != EXTRACT_MARKER && it.canRead() && it.length() > 0L }
            .count()
    }

    private fun copyAssetTree(assets: AssetManager, assetPath: String, target: File, rootDir: File): Int {
        val children = assets.list(assetPath)
        if (children.isNullOrEmpty()) {
            val rootCanonical = rootDir.canonicalPath.trimEnd(File.separatorChar) + File.separatorChar
            val targetCanonical = target.canonicalPath
            if (targetCanonical != rootDir.canonicalPath && !targetCanonical.startsWith(rootCanonical)) {
                throw IOException("Target ekstraksi berada di luar direktori aset: $targetCanonical")
            }
            target.parentFile?.mkdirs()
            val tmp = File(target.parentFile, "\${target.name}.tmp")
            return try {
                assets.open(assetPath).use { input ->
                    FileOutputStream(tmp).use { output ->
                        input.copyTo(output, bufferSize = 32 * 1024)
                        output.fd.sync()
                    }
                }
                if (!tmp.renameTo(target)) {
                    tmp.copyTo(target, overwrite = true)
                    tmp.delete()
                }
                target.setReadable(true, true)
                if (target.exists() && target.length() > 0L) 1 else 0
            } catch (_: java.io.FileNotFoundException) {
                tmp.delete()
                // Empty asset directory on Android AssetManager yields null/empty list().
                0
            }
        }
        if (!target.exists() && !target.mkdirs()) {
            throw IOException("Tidak dapat membuat direktori aset: \${target.absolutePath}")
        }
        var copied = 0
        for (child in children) {
            if (!isSafeChildName(child)) continue
            val nextTarget = ensureConfinedChild(target, child)
            copied += copyAssetTree(assets, "$assetPath/$child", nextTarget, rootDir)
        }
        return copied
    }

    fun inspectAssetFiles(context: Context): List<AssetFileReport> {
        val assets = context.assets
        val topLevel = runCatching { assets.list(APK_ASSETS_ROOT)?.toSet().orEmpty() }
            .getOrDefault(emptySet())
        val expectedHashes = readExpectedSha256Map(assets)
        val expectedSizes = readExpectedSizeMap(assets)
        val targetDir = getExtractDir(context)
        return REQUIRED_ASSET_FILES.map { fileName ->
            val inApk = fileName in topLevel && assetExistsAndNonEmptyInApk(assets, "$APK_ASSETS_ROOT/$fileName")
            val diskFile = runCatching { ensureConfinedChild(targetDir, fileName) }.getOrNull()
            val existsOnDisk = diskFile != null && diskFile.isFile
            val readable = existsOnDisk && diskFile!!.canRead() && diskFile.length() > 0L
            val sizeBytes = if (existsOnDisk) diskFile!!.length() else 0L
            val expectedHash = expectedHashes[fileName]
            val expectedSize = expectedSizes[fileName]
            val sizeMatch = expectedSize == null || sizeBytes == expectedSize
            val sha256Match = if (!readable || !sizeMatch) {
                false
            } else if (expectedHash == null) {
                true
            } else {
                sha256Hex(diskFile!!) == expectedHash
            }
            val status = when {
                readable && inApk && sizeMatch && sha256Match -> "ok"
                readable && inApk && (!sizeMatch || !sha256Match) -> "error"
                readable && !inApk -> "warning"
                inApk && !readable -> "warning"
                else -> "error"
            }
            val note = when {
                readable && inApk && sizeMatch && sha256Match ->
                    if (expectedHash != null) "Tersedia, ukuran & SHA-256 cocok (\${sizeBytes} B)."
                    else "Tersedia di APK & terekstrak (\${sizeBytes} B)."
                readable && inApk && !sizeMatch -> "Ukuran file tidak sesuai manifest (didapat \${sizeBytes} B, seharusnya \${expectedSize} B). Jalankan Repair PPSSPP."
                readable && inApk && !sha256Match -> "Checksum SHA-256 tidak cocok (file rusak). Jalankan Repair PPSSPP."
                inApk && !existsOnDisk -> "Ada di APK, belum diekstrak. Jalankan Repair PPSSPP."
                inApk && !readable -> "File ada tapi kosong/tidak terbaca. Jalankan Repair PPSSPP."
                !inApk && readable -> "Terekstrak lokal, namun tidak ada di assets/ppsspp/ APK ini."
                fileName == "ui_atlas.zim" -> "Hilang (catatan: PPSSPP v1.18.1 resmi memakai ui_atlas.zim, bukan ui_atlas.zip)."
                else -> "Hilang dari APK assets/ppsspp/. Build ulang dengan workflow nexora-debug-ota.yml, nexora-android-build.yml, atau nexora-psp-build.yml."
            }
            AssetFileReport(
                name = fileName,
                inApk = inApk,
                extracted = existsOnDisk,
                readable = readable,
                sizeBytes = sizeBytes,
                sha256Match = sha256Match,
                status = status,
                note = note,
            )
        }
    }

    fun buildVerifyAssetsJson(context: Context, attemptRepair: Boolean = false): String {
        val status = inspectAndExtract(context, forceReextract = attemptRepair)
        val arr = org.json.JSONArray()
        status.files.forEach { f ->
            arr.put(
                JSONObject()
                    .put("name", f.name)
                    .put("inApk", f.inApk)
                    .put("extracted", f.extracted)
                    .put("readable", f.readable)
                    .put("sizeBytes", f.sizeBytes)
                    .put("sha256Match", f.sha256Match)
                    .put("status", f.status)
                    .put("note", f.note)
            )
        }
        return JSONObject()
            .put("ok", status.apkAssetsPresent && status.extracted && status.missingFiles.isEmpty())
            .put("apkAssetsPresent", status.apkAssetsPresent)
            .put("extracted", status.extracted)
            .put("extractPath", status.extractPath ?: JSONObject.NULL)
            .put("extractedFileCount", status.extractedFileCount)
            .put("manifestVersion", status.manifestVersion ?: JSONObject.NULL)
            .put("missingFiles", org.json.JSONArray(status.missingFiles))
            .put("repaired", attemptRepair && status.extracted && status.missingFiles.isEmpty())
            .put("userDataPreserved", true)
            .put("error", status.error ?: JSONObject.NULL)
            .put("files", arr)
            .put("checkedAtMs", System.currentTimeMillis())
            .toString()
    }

    fun inspectAndExtract(context: Context, forceReextract: Boolean = false): AssetsStatus {
        val assets = context.assets
        val (hasRoot, missingInApk) = findMissingInApk(assets)
        if (!hasRoot) {
            return AssetsStatus(
                apkAssetsPresent = false,
                extracted = false,
                extractPath = null,
                missingFiles = missingInApk,
                extractedFileCount = 0,
                manifestVersion = null,
                error = "Direktori assets/ppsspp/ belum dikemas ke dalam APK. Pasang APK dari workflow GitHub Actions 'nexora-debug-ota.yml', 'nexora-android-build.yml', atau 'nexora-psp-build.yml'.",
                files = inspectAssetFiles(context),
            )
        }
        if (missingInApk.isNotEmpty()) {
            return AssetsStatus(
                apkAssetsPresent = false,
                extracted = false,
                extractPath = null,
                missingFiles = missingInApk,
                extractedFileCount = 0,
                manifestVersion = readApkManifestVersion(assets),
                error = "Assets PPSSPP di APK tidak lengkap (hilang: \${missingInApk.joinToString(", ")}).",
                files = inspectAssetFiles(context),
            )
        }

        val manifestVer = readApkManifestVersion(assets) ?: PspNativeBridge.PPSSPP_PINNED_VERSION
        val expectedHashes = readExpectedSha256Map(assets)
        val targetDir = getExtractDir(context)
        val marker = File(targetDir, EXTRACT_MARKER)

        val alreadyValid = !forceReextract &&
            marker.isFile &&
            runCatching { marker.readText().trim() == manifestVer }.getOrDefault(false) &&
            REQUIRED_ASSET_FILES.all { req ->
                val f = File(targetDir, req)
                if (!f.isFile || !f.canRead() || f.length() <= 0L) return@all false
                val expected = expectedHashes[req]
                expected == null || sha256Hex(f) == expected
            }

        if (alreadyValid) {
            return AssetsStatus(
                apkAssetsPresent = true,
                extracted = true,
                extractPath = targetDir.absolutePath,
                missingFiles = emptyList(),
                extractedFileCount = countReadableFiles(targetDir),
                manifestVersion = manifestVer,
                error = null,
                files = inspectAssetFiles(context),
            )
        }

        return try {
            if (!targetDir.exists()) targetDir.mkdirs()
            // Repair strictly extracts into filesDir/ppsspp/assets/; never deletes filesDir/ppsspp/PSP/.
            val copiedCount = copyAssetTree(assets, APK_ASSETS_ROOT, targetDir, targetDir)
            val missingOrCorruptAfter = REQUIRED_ASSET_FILES.filter { req ->
                val f = File(targetDir, req)
                if (!f.isFile || !f.canRead() || f.length() <= 0L) return@filter true
                val expected = expectedHashes[req]
                expected != null && sha256Hex(f) != expected
            }
            if (missingOrCorruptAfter.isNotEmpty() || copiedCount <= 0) {
                AssetsStatus(
                    apkAssetsPresent = true,
                    extracted = false,
                    extractPath = targetDir.absolutePath,
                    missingFiles = missingOrCorruptAfter,
                    extractedFileCount = copiedCount,
                    manifestVersion = manifestVer,
                    error = "Ekstraksi assets PPSSPP tidak lengkap atau checksum SHA-256 tidak cocok: \${missingOrCorruptAfter.joinToString(", ")}",
                    files = inspectAssetFiles(context),
                )
            } else {
                marker.writeText(manifestVer)
                marker.setReadable(true, true)
                AssetsStatus(
                    apkAssetsPresent = true,
                    extracted = true,
                    extractPath = targetDir.absolutePath,
                    missingFiles = emptyList(),
                    extractedFileCount = copiedCount,
                    manifestVersion = manifestVer,
                    error = null,
                    files = inspectAssetFiles(context),
                )
            }
        } catch (err: Exception) {
            AssetsStatus(
                apkAssetsPresent = true,
                extracted = false,
                extractPath = targetDir.absolutePath,
                missingFiles = REQUIRED_ASSET_FILES,
                extractedFileCount = 0,
                manifestVersion = manifestVer,
                error = "Gagal mengekstrak assets PPSSPP: \${err.message ?: err.javaClass.simpleName}",
                files = inspectAssetFiles(context),
            )
        }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspNativeBridge.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Bridge ABI-safe untuk core native PPSSPP (libppsspp_jni.so) + JNI PspNativeCore + PspAssetsManager dengan pipeline inisialisasi 6-tahap jujur dan Retry nyata (tanpa stub/dummy .so).',
    content: `package com.nexora.system.pshub

import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Bridge native in-process untuk core PPSSPP resmi (GPL-2.0-or-later).
 *
 * Prinsip keamanan & kejujuran:
 * 1. Hanya memuat libppsspp_jni.so sesuai ABI proses (tidak pernah memuat 64-bit pada proses 32-bit).
 * 2. Tidak pernah membuat/memakai dummy .so atau berpura-pura core aktif jika library tidak ada.
 * 3. Memverifikasi & mengekstrak assets/ppsspp/ secara nyata sebelum core init.
 * 4. Mengembalikan status eksplisit CORE READY atau CORE NOT AVAILABLE beserta errorCode & langkah init.
 * 5. Mendukung Retry nyata yang membersihkan cache kegagalan dan memuat ulang seluruh tahap.
 */
object PspNativeBridge {
    const val PPSSPP_NATIVE_LIB = "ppsspp_jni"
    const val PPSSPP_PINNED_VERSION = "v1.18.1"
    const val PPSSPP_UPSTREAM_REPO = "https://github.com/hrydgard/ppsspp"
    const val PPSSPP_LICENSE = "GPL-2.0-or-later"
    const val PPSSPP_EMBEDDED_ACTIVITY_CLASS = "org.ppsspp.ppsspp.PpssppActivity"
    const val PPSSPP_NATIVE_APP_CLASS = "org.ppsspp.ppsspp.NativeApp"

    val ALLOWED_ABIS = setOf("arm64-v8a", "armeabi-v7a")

    @Volatile
    private var loadAttempted = false

    @Volatile
    private var libraryLoaded = false

    @Volatile
    private var loadedAbi: String? = null

    @Volatile
    private var loadError: String? = null

    @Volatile
    private var coreInitialized = false

    data class InitStep(
        val id: String,
        val label: String,
        val status: String, // "ok" | "missing" | "error"
        val detail: String,
    )

    data class CoreStatus(
        val coreAvailable: Boolean,
        val coreState: String,
        val coreMode: String,
        val coreVersion: String,
        val loadedAbi: String?,
        val deviceAbi: String,
        val abiMatched: Boolean,
        val is64BitProcess: Boolean,
        val supportedAbis: List<String>,
        val vulkanSupported: Boolean,
        val gles3Supported: Boolean,
        val nativeLibLoaded: Boolean,
        val nativeBridgeLoaded: Boolean,
        val jniFunctionsReady: Boolean,
        val nativeBindingPresent: Boolean,
        val embeddedActivityPresent: Boolean,
        val runtimeAssetsPresent: Boolean,
        val assetsExtracted: Boolean,
        val assetsExtractPath: String?,
        val missingAssets: List<String>,
        val coreInitialized: Boolean,
        val rendererReady: Boolean,
        val audioBackend: String,
        val errorCode: String?,
        val reason: String?,
        val technicalError: String?,
        val nativeLibDir: String?,
        val apkBundledPpssppAbis: List<String> = emptyList(),
        val initSteps: List<InitStep>,
        val checkedAtMs: Long,
        val license: String,
        val upstreamRepo: String,
    )

    // Reads lib/<abi>/libppsspp_jni.so entries directly from the installed APK ZIP
    // so useLegacyPackaging=false (Android 10-15) accurately distinguishes LIBRARY_MISSING
    // from cross-ABI INCOMPATIBLE installations.
    fun inspectApkPpssppAbis(context: Context): List<String> {
        val apkPath = context.applicationInfo?.sourceDir ?: return emptyList()
        if (apkPath.isBlank()) return emptyList()
        return runCatching {
            java.util.zip.ZipFile(apkPath).use { zip ->
                val found = mutableListOf<String>()
                val entries = zip.entries()
                while (entries.hasMoreElements()) {
                    val name = entries.nextElement().name
                    if (name.startsWith("lib/") && name.endsWith("/libppsspp_jni.so")) {
                        val abi = name.removePrefix("lib/").removeSuffix("/libppsspp_jni.so")
                        if (abi.isNotBlank() && !abi.contains('/')) {
                            found.add(abi)
                        }
                    }
                }
                found.distinct()
            }
        }.getOrDefault(emptyList())
    }

    fun detectProcessAbi(): String {
        val abis = Build.SUPPORTED_ABIS?.toList().orEmpty()
        val is64Bit = Process.is64Bit()
        return if (is64Bit) {
            abis.firstOrNull { it == "arm64-v8a" } ?: abis.firstOrNull() ?: "unknown"
        } else {
            abis.firstOrNull { it == "armeabi-v7a" } ?: abis.firstOrNull { !it.contains("64") } ?: "unknown"
        }
    }

    @Synchronized
    fun ensureCoreLoaded(forceRetry: Boolean = false, nativeLibDir: String? = null): Boolean {
        if (loadAttempted && !forceRetry && libraryLoaded) return true
        if (loadAttempted && !forceRetry) return false
        loadAttempted = true

        val processAbi = detectProcessAbi()
        if (processAbi !in ALLOWED_ABIS) {
            libraryLoaded = false
            loadedAbi = null
            loadError = "ABI perangkat ($processAbi) tidak termasuk target resmi NEXORA (arm64-v8a / armeabi-v7a)."
            return false
        }

        if (!Process.is64Bit() && processAbi == "arm64-v8a") {
            libraryLoaded = false
            loadedAbi = null
            loadError = "Ditolak: proses 32-bit tidak boleh memuat library arm64-v8a."
            return false
        }

        // Preload c++_shared safely for nexora_native if present (PPSSPP itself links c++_static).
        runCatching { System.loadLibrary("c++_shared") }

        val firstAttemptError = try {
            System.loadLibrary(PPSSPP_NATIVE_LIB)
            libraryLoaded = true
            loadedAbi = processAbi
            loadError = null
            return true
        } catch (err: UnsatisfiedLinkError) {
            err.message ?: "libppsspp_jni.so belum dikemas ke dalam APK ini."
        } catch (err: SecurityException) {
            err.message ?: "Izin pemuatan library native ditolak."
        }

        // Fallback: cek langsung di nativeLibraryDir (mengatasi edge-case linker namespace Android 10-15)
        if (!nativeLibDir.isNullOrBlank()) {
            val candidate = File(nativeLibDir, "lib\${PPSSPP_NATIVE_LIB}.so")
            if (candidate.isFile) {
                try {
                    System.load(candidate.absolutePath)
                    libraryLoaded = true
                    loadedAbi = processAbi
                    loadError = null
                    return true
                } catch (err: UnsatisfiedLinkError) {
                    libraryLoaded = false
                    loadedAbi = null
                    loadError = err.message ?: firstAttemptError
                    return false
                } catch (err: SecurityException) {
                    libraryLoaded = false
                    loadedAbi = null
                    loadError = err.message ?: firstAttemptError
                    return false
                }
            }
        }

        libraryLoaded = false
        loadedAbi = null
        loadError = firstAttemptError
        return false
    }

    @Synchronized
    fun retryCoreInitialization(context: Context): CoreStatus {
        loadAttempted = false
        libraryLoaded = false
        loadedAbi = null
        loadError = null
        coreInitialized = false
        return probeStatus(context, forceRetry = true)
    }

    fun isVulkanSupported(context: Context): Boolean {
        return runCatching {
            context.packageManager.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_LEVEL)
        }.getOrDefault(false)
    }

    fun isGles3Supported(context: Context): Boolean {
        return runCatching {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
            am.deviceConfigurationInfo.reqGlEsVersion >= 0x00030000
        }.getOrDefault(false)
    }

    fun hasClass(className: String): Boolean {
        return runCatching {
            Class.forName(className, false, PspNativeBridge::class.java.classLoader)
            true
        }.getOrDefault(false)
    }

    fun getPspRootDir(context: Context): File {
        val dir = File(context.filesDir, "ppsspp/PSP")
        if (!dir.exists()) dir.mkdirs()
        File(dir, "SYSTEM").mkdirs()
        File(dir, "SAVEDATA").mkdirs()
        File(dir, "PPSSPP_STATE").mkdirs()
        return dir
    }

    fun hasRuntimeAssets(context: Context): Boolean {
        return PspAssetsManager.inspectAndExtract(context, forceReextract = false).extracted
    }

    fun probeStatus(context: Context, forceRetry: Boolean = false): CoreStatus {
        // Tahap 1: Device Detection
        val nativeLibDir = context.applicationInfo?.nativeLibraryDir
        val apkSourceDir = context.applicationInfo?.sourceDir
        val apkBundledAbis = inspectApkPpssppAbis(context)

        // Tahap 2: ABI Detection (prioritas arm64-v8a pada proses 64-bit)
        val processAbi = detectProcessAbi()
        val abiSupported = processAbi in ALLOWED_ABIS
        val wrongAbiOnlyInApk = abiSupported && apkBundledAbis.isNotEmpty() && processAbi !in apkBundledAbis

        // Tahap 3: Load JNI Bridge first & set nativeLibDir/apkSourceDir before probing libppsspp_jni.so
        // so C++ dlopen can inspect uncompressed page-aligned base.apk!/lib/<abi>/libppsspp_jni.so.
        val bridgeLoaded = PspNativeCore.ensureBridgeLoaded(forceRetry = forceRetry)
        if (bridgeLoaded && !nativeLibDir.isNullOrBlank()) {
            runCatching { PspNativeCore.setNativeLibDir(nativeLibDir) }
        }
        if (bridgeLoaded && !apkSourceDir.isNullOrBlank()) {
            runCatching { PspNativeCore.setApkSourceDir(apkSourceDir) }
        }

        // Native Library Verification (reject cross-ABI APK immediately without unsafe dlopen)
        val loaded = if (wrongAbiOnlyInApk) {
            loadAttempted = true
            libraryLoaded = false
            loadedAbi = null
            loadError = "ABI mismatch: perangkat menggunakan $processAbi, tetapi APK hanya memuat libppsspp_jni.so untuk \${apkBundledAbis.joinToString(", ")}."
            false
        } else {
            ensureCoreLoaded(forceRetry = forceRetry, nativeLibDir = nativeLibDir)
        }
        val abiMatched = loaded && loadedAbi != null && loadedAbi == processAbi && abiSupported

        val diagObj = if (bridgeLoaded) {
            runCatching {
                val raw = if (forceRetry && !nativeLibDir.isNullOrBlank()) {
                    PspNativeCore.retryLoadLibraryJson(nativeLibDir)
                } else {
                    PspNativeCore.getCoreDiagnosticsJson()
                }
                JSONObject(raw)
            }.getOrNull()
        } else {
            null
        }

        // Tahap 4: Asset Verification (LICENSE.TXT, ppge_atlas.zim, ui_atlas.zim, compat.ini)
        val assetsStatus = PspAssetsManager.inspectAndExtract(context, forceReextract = forceRetry)
        val assetsPresent = assetsStatus.apkAssetsPresent
        val assetsExtracted = assetsStatus.extracted

        // Tahap 5: JNI Initialization (org.ppsspp.ppsspp.NativeApp + JNI_OnLoad + NativeApp_* symbols)
        val bindingPresent = hasClass(PPSSPP_NATIVE_APP_CLASS)
        val embeddedActivity = hasClass(PPSSPP_EMBEDDED_ACTIVITY_CLASS)
        val jniSymbolsOk = diagObj?.optBoolean("jniFunctionsReady", false) ?: false
        val jniReady = bridgeLoaded && bindingPresent && jniSymbolsOk

        // Tahap 6: Graphics Backend Initialization
        val vulkan = isVulkanSupported(context)
        val gles3 = isGles3Supported(context)
        val nativeRendererOk = diagObj?.optBoolean("rendererReady", vulkan || gles3) ?: (vulkan || gles3)
        val rendererReady = nativeRendererOk && (vulkan || gles3)

        // Tahap 7: Audio Initialization
        val audioBackend = diagObj?.optString("activeAudioBackend", "Auto") ?: "Auto"
        val audioReady = audioBackend.isNotBlank() && audioBackend != "Unavailable" && audioBackend != "None"

        // Tahap 8: PSP Core Initialization (hanya dijalankan jika tahap 1-6 lulus)
        var coreInitOk = false
        if (loaded && abiMatched && jniReady && assetsExtracted && rendererReady) {
            coreInitOk = runCatching {
                PspNativeCore.initializeEmulator(
                    dataDir = getPspRootDir(context).absolutePath,
                    assetsDir = assetsStatus.extractPath ?: "",
                    requestedAbi = processAbi,
                    preferVulkan = vulkan,
                    width = 480,
                    height = 272,
                )
            }.getOrDefault(false)
            coreInitialized = coreInitOk
        } else {
            coreInitialized = false
        }

        // Tahap 9: Game Scanner Initialization (SAF storage check)
        val store = runCatching { PsHubLibraryStore(context) }.getOrNull()
        val lastTreeUri = store?.getLastTreeUri().orEmpty()
        val scannerReady = store != null

        val freshDiag = if (bridgeLoaded && coreInitOk) {
            runCatching { JSONObject(PspNativeCore.getCoreDiagnosticsJson()) }.getOrNull() ?: diagObj
        } else {
            diagObj
        }

        val available = loaded && abiMatched && jniReady && assetsPresent && assetsExtracted && coreInitOk && rendererReady

        val errCode = when {
            available -> null
            wrongAbiOnlyInApk -> "abi_mismatch"
            !loaded -> {
                val msg = (loadError ?: freshDiag?.optString("lastError").orEmpty()).lowercase()
                if (msg.contains("elf class") || msg.contains("abi mismatch") || msg.contains("not for this machine")) "abi_mismatch"
                else "library_missing"
            }
            !abiMatched -> "abi_mismatch"
            !bridgeLoaded || !bindingPresent || !jniSymbolsOk -> "jni_failed"
            !assetsPresent -> "assets_missing"
            !assetsExtracted -> "assets_extract_failed"
            !rendererReady -> "renderer_unavailable"
            !coreInitOk -> "core_init_failed"
            else -> "core_init_failed"
        }

        val reason = when (errCode) {
            null -> null
            "library_missing" -> "native_core_not_bundled"
            "abi_mismatch" -> "abi_mismatch"
            "jni_failed" -> "native_jni_binding_missing"
            "assets_missing" -> "ppsspp_assets_missing"
            "assets_extract_failed" -> "ppsspp_assets_extract_failed"
            "renderer_unavailable" -> "renderer_unavailable"
            else -> "core_init_failed"
        }

        val technicalError = when (errCode) {
            null -> null
            "library_missing" -> loadError ?: freshDiag?.optString("lastError")?.takeIf { it.isNotBlank() }
                ?: "libppsspp_jni.so belum dikompilasi/dikemas ke lib/$processAbi/."
            "abi_mismatch" -> loadError
                ?: "ABI mismatch: proses meminta $processAbi (\${if (Process.is64Bit()) "64-bit" else "32-bit"}), library dimuat: \${loadedAbi ?: apkBundledAbis.joinToString(", ").ifBlank { "none" }}."
            "jni_failed" -> when {
                !bridgeLoaded -> PspNativeCore.getBridgeLoadError() ?: "libnexora_native.so gagal dimuat."
                !bindingPresent -> "Kelas org.ppsspp.ppsspp.NativeApp tidak ditemukan di DEX."
                else -> freshDiag?.optString("lastError")?.takeIf { it.isNotBlank() }
                    ?: "Simbol JNI_OnLoad / NativeApp_* tidak ditemukan di libppsspp_jni.so."
            }
            "assets_missing", "assets_extract_failed" -> assetsStatus.error
                ?: "Direktori assets/ppsspp/ belum lengkap atau gagal diekstrak."
            "renderer_unavailable" -> "Vulkan maupun OpenGL ES 3.0 tidak tersedia pada perangkat ini."
            else -> freshDiag?.optString("lastError")?.takeIf { it.isNotBlank() }
                ?: "Inisialisasi core emulator PPSSPP gagal."
        }

        val steps = listOf(
            InitStep(
                id = "device_detect",
                label = "Device Detection",
                status = "ok",
                detail = "Android API \${Build.VERSION.SDK_INT} · \${if (Process.is64Bit()) "64-bit" else "32-bit"} process",
            ),
            InitStep(
                id = "abi_match",
                label = "ABI Detection",
                status = when {
                    !abiSupported || wrongAbiOnlyInApk -> "error"
                    abiMatched -> "ok"
                    !loaded -> "missing"
                    else -> "error"
                },
                detail = when {
                    wrongAbiOnlyInApk -> "Mismatch: proses=$processAbi, APK=\${apkBundledAbis.joinToString(", ")}"
                    abiMatched -> "$processAbi (\${if (Process.is64Bit()) "64-bit" else "32-bit"}) cocok"
                    !loaded -> "Menunggu libppsspp_jni.so ($processAbi)"
                    else -> "Mismatch: proses=$processAbi, library=\${loadedAbi ?: "unknown"}"
                },
            ),
            InitStep(
                id = "native_lib",
                label = "Native Library Verification",
                status = if (loaded) "ok" else if (wrongAbiOnlyInApk) "error" else "missing",
                detail = when {
                    loaded -> "libppsspp_jni.so dimuat ($loadedAbi)"
                    wrongAbiOnlyInApk -> "APK hanya berisi libppsspp_jni.so untuk: \${apkBundledAbis.joinToString(", ")}"
                    else -> loadError ?: "libppsspp_jni.so tidak ditemukan di APK"
                },
            ),
            InitStep(
                id = "assets",
                label = "Asset Verification",
                status = when {
                    assetsPresent && assetsExtracted -> "ok"
                    !assetsPresent -> "missing"
                    else -> "error"
                },
                detail = when {
                    assetsPresent && assetsExtracted -> "\${assetsStatus.extractedFileCount} file diekstrak ke \${assetsStatus.extractPath}"
                    assetsStatus.missingFiles.isNotEmpty() -> "File hilang/rusak: \${assetsStatus.missingFiles.joinToString(", ")}"
                    else -> assetsStatus.error ?: "assets/ppsspp/ belum tersedia"
                },
            ),
            InitStep(
                id = "jni_bridge",
                label = "JNI Initialization",
                status = if (jniReady) "ok" else if (bridgeLoaded && (!bindingPresent || loaded)) "error" else "missing",
                detail = when {
                    jniReady -> "libnexora_native.so + NativeApp + \${freshDiag?.optInt("jniNativeAppSymbols", 0) ?: 0} simbol siap"
                    !bridgeLoaded -> PspNativeCore.getBridgeLoadError() ?: "libnexora_native.so gagal dimuat"
                    !bindingPresent -> "Kelas org.ppsspp.ppsspp.NativeApp tidak ada"
                    else -> "Simbol JNI_OnLoad / NativeApp_* belum terdeteksi"
                },
            ),
            InitStep(
                id = "renderer",
                label = "Graphics Backend Initialization",
                status = if (rendererReady) "ok" else "error",
                detail = if (rendererReady) {
                    "Vulkan=\${if (vulkan) "Ya" else "Tidak"} · GLES3=\${if (gles3) "Ya" else "Tidak"}"
                } else {
                    "Vulkan dan OpenGL ES 3.0 tidak tersedia"
                },
            ),
            InitStep(
                id = "audio_backend",
                label = "Audio Initialization",
                status = if (audioReady) "ok" else if (!loaded) "missing" else "error",
                detail = if (audioReady) "Backend terdeteksi: $audioBackend" else "Audio backend belum tersedia ($audioBackend)",
            ),
            InitStep(
                id = "core_init",
                label = "PSP Core Initialization",
                status = if (coreInitOk) "ok" else if (loaded && assetsExtracted && jniReady) "error" else "missing",
                detail = if (coreInitOk) {
                    "PPSSPP $PPSSPP_PINNED_VERSION terinisialisasi"
                } else {
                    technicalError ?: "Menunggu seluruh komponen wajib siap"
                },
            ),
            InitStep(
                id = "game_scanner",
                label = "Game Scanner Initialization",
                status = if (scannerReady) "ok" else "error",
                detail = when {
                    !scannerReady -> "Penyimpanan scanner SAF tidak dapat diinisialisasi"
                    lastTreeUri.isNotBlank() -> "SAF scanner siap (folder tersimpan tersedia)"
                    else -> "SAF scanner siap — pilih folder ISO/CSO/PBP"
                },
            ),
        )

        return CoreStatus(
            coreAvailable = available,
            coreState = if (available) "CORE READY" else "CORE NOT AVAILABLE",
            coreMode = "integrated",
            coreVersion = PPSSPP_PINNED_VERSION,
            loadedAbi = if (loaded) loadedAbi else null,
            deviceAbi = processAbi,
            abiMatched = abiMatched,
            is64BitProcess = Process.is64Bit(),
            supportedAbis = Build.SUPPORTED_ABIS?.toList().orEmpty(),
            vulkanSupported = vulkan,
            gles3Supported = gles3,
            nativeLibLoaded = loaded,
            nativeBridgeLoaded = bridgeLoaded,
            jniFunctionsReady = jniSymbolsOk,
            nativeBindingPresent = bindingPresent,
            embeddedActivityPresent = embeddedActivity,
            runtimeAssetsPresent = assetsPresent,
            assetsExtracted = assetsExtracted,
            assetsExtractPath = assetsStatus.extractPath,
            missingAssets = assetsStatus.missingFiles,
            coreInitialized = coreInitOk,
            rendererReady = rendererReady,
            audioBackend = audioBackend,
            errorCode = errCode,
            reason = reason,
            technicalError = technicalError,
            nativeLibDir = nativeLibDir,
            apkBundledPpssppAbis = apkBundledAbis,
            initSteps = steps,
            checkedAtMs = System.currentTimeMillis(),
            license = PPSSPP_LICENSE,
            upstreamRepo = PPSSPP_UPSTREAM_REPO,
        )
    }

    fun getStatusJson(context: Context, forceRetry: Boolean = false): String {
        val status = probeStatus(context, forceRetry = forceRetry)
        val abiArr = JSONArray().apply { status.supportedAbis.forEach { put(it) } }
        val missingAssetsArr = JSONArray().apply { status.missingAssets.forEach { put(it) } }
        val assetFilesArr = JSONArray().apply {
            PspAssetsManager.inspectAssetFiles(context).forEach { f ->
                put(
                    JSONObject()
                        .put("name", f.name)
                        .put("inApk", f.inApk)
                        .put("extracted", f.extracted)
                        .put("readable", f.readable)
                        .put("sizeBytes", f.sizeBytes)
                        .put("status", f.status)
                        .put("note", f.note)
                )
            }
        }
        val storageDir = getPspRootDir(context)
        val storageWritable = storageDir.isDirectory && storageDir.canRead() && storageDir.canWrite()
        val freeStorageMb = runCatching { storageDir.usableSpace / (1024L * 1024L) }.getOrDefault(0L)
        val stepsArr = JSONArray().apply {
            status.initSteps.forEach { step ->
                put(
                    JSONObject()
                        .put("id", step.id)
                        .put("label", step.label)
                        .put("status", step.status)
                        .put("detail", step.detail)
                )
            }
        }
        val cachedNativeDiag = if (status.nativeBridgeLoaded) {
            runCatching { JSONObject(PspNativeCore.getCoreDiagnosticsJson()) }.getOrNull()
        } else null
        return JSONObject()
            .put("installed", status.coreAvailable)
            .put("coreAvailable", status.coreAvailable)
            .put("coreState", status.coreState)
            .put("coreMode", status.coreMode)
            .put("coreVersion", status.coreVersion)
            .put("loadedAbi", status.loadedAbi ?: JSONObject.NULL)
            .put("deviceAbi", status.deviceAbi)
            .put("abiMatched", status.abiMatched)
            .put("is64BitProcess", status.is64BitProcess)
            .put("packageName", context.packageName)
            .put(
                "edition",
                if (status.coreAvailable) "PPSSPP Integrated (\${status.coreVersion})"
                else "CORE NOT AVAILABLE"
            )
            .put("versionName", status.coreVersion)
            .put("supportedAbis", abiArr)
            .put("apkBundledPpssppAbis", JSONArray(status.apkBundledPpssppAbis))
            .put("vulkanSupported", status.vulkanSupported)
            .put("gles3Supported", status.gles3Supported)
            .put("nativeLibLoaded", status.nativeLibLoaded)
            .put("nativeBridgeLoaded", status.nativeBridgeLoaded)
            .put("jniFunctionsReady", status.jniFunctionsReady)
            .put("nativeBindingPresent", status.nativeBindingPresent)
            .put("embeddedActivityPresent", status.embeddedActivityPresent)
            .put("runtimeAssetsPresent", status.runtimeAssetsPresent)
            .put("assetsExtracted", status.assetsExtracted)
            .put("assetsExtractPath", status.assetsExtractPath ?: JSONObject.NULL)
            .put("missingAssets", missingAssetsArr)
            .put("assetFiles", assetFilesArr)
            .put("storageWritable", storageWritable)
            .put("freeStorageMb", freeStorageMb)
            .put("coreInitialized", status.coreInitialized)
            .put("rendererReady", status.rendererReady)
            .put("audioBackend", status.audioBackend)
            .put("audioReady", status.audioBackend.isNotBlank() && status.audioBackend != "Unavailable" && status.audioBackend != "None")
            .put("gameLoaded", cachedNativeDiag?.optBoolean("gameLoaded", false) ?: false)
            .put("launchTestPassed", cachedNativeDiag?.optBoolean("launchTestPassed", false) ?: false)
            .put("jniOnLoadFound", cachedNativeDiag?.optBoolean("jniOnLoadFound", false) ?: false)
            .put("jniNativeAppSymbols", cachedNativeDiag?.optInt("jniNativeAppSymbols", 0) ?: 0)
            .put("missingJniSymbols", cachedNativeDiag?.optJSONArray("missingJniSymbols") ?: JSONArray())
            .put("loadedLibPath", cachedNativeDiag?.optString("loadedLibPath")?.ifBlank { null } ?: JSONObject.NULL)
            .put("vulkanFallbackActive", !status.vulkanSupported && status.gles3Supported)
            .put("errorCode", status.errorCode ?: JSONObject.NULL)
            .put("reason", status.reason ?: JSONObject.NULL)
            .put("detail", status.technicalError ?: JSONObject.NULL)
            .put("technicalError", status.technicalError ?: JSONObject.NULL)
            .put("nativeLibDir", status.nativeLibDir ?: JSONObject.NULL)
            .put("initSteps", stepsArr)
            .put("checkedAtMs", status.checkedAtMs)
            .put("license", status.license)
            .put("upstreamRepo", status.upstreamRepo)
            .put("officialSiteUrl", PPSSPP_UPSTREAM_REPO)
            .put("androidSdk", Build.VERSION.SDK_INT)
            .toString()
    }

    fun openReadOnlyFd(context: Context, uri: Uri): ParcelFileDescriptor? {
        return runCatching {
            context.contentResolver.openFileDescriptor(uri, "r")
        }.getOrNull()
    }

    fun sendNativeMessage(key: String, value: String): Boolean {
        if (!ensureCoreLoaded()) return false
        return runCatching {
            val cls = Class.forName(PPSSPP_NATIVE_APP_CLASS)
            val method = cls.getMethod("sendMessage", String::class.java, String::class.java)
            method.invoke(null, key, value)
            true
        }.getOrDefault(false)
    }

    // Typed lifecycle wrappers forwarding directly to PspNativeCore JNI + PspAssetsManager
    fun initializeEmulator(context: Context, preferVulkan: Boolean, width: Int, height: Int): Boolean {
        val nativeLibDir = context.applicationInfo?.nativeLibraryDir
        if (!ensureCoreLoaded(nativeLibDir = nativeLibDir) || !PspNativeCore.ensureBridgeLoaded()) {
            return false
        }
        val apkSourceDir = context.applicationInfo?.sourceDir
        if (!nativeLibDir.isNullOrBlank()) {
            runCatching { PspNativeCore.setNativeLibDir(nativeLibDir) }
        }
        if (!apkSourceDir.isNullOrBlank()) {
            runCatching { PspNativeCore.setApkSourceDir(apkSourceDir) }
        }
        val assets = PspAssetsManager.inspectAndExtract(context, forceReextract = false)
        if (!assets.extracted || assets.extractPath.isNullOrBlank()) {
            return false
        }
        return runCatching {
            PspNativeCore.initializeEmulator(
                dataDir = getPspRootDir(context).absolutePath,
                assetsDir = assets.extractPath,
                requestedAbi = detectProcessAbi(),
                preferVulkan = preferVulkan,
                width = width,
                height = height,
            )
        }.getOrDefault(false)
    }

    fun loadGameFd(fd: Int, uri: String, formatHint: String): Boolean {
        if (!ensureCoreLoaded() || !PspNativeCore.ensureBridgeLoaded()) return false
        return runCatching { PspNativeCore.loadGame(fd, uri, formatHint) }.getOrDefault(false)
    }

    fun startEmulation(): Boolean = PspNativeCore.ensureBridgeLoaded() && PspNativeCore.startEmulation()
    fun pauseEmulation() { if (PspNativeCore.ensureBridgeLoaded()) PspNativeCore.pauseEmulation() }
    fun resumeEmulation() { if (PspNativeCore.ensureBridgeLoaded()) PspNativeCore.resumeEmulation() }
    fun stopEmulation() { if (PspNativeCore.ensureBridgeLoaded()) PspNativeCore.stopEmulation() }
    fun resetEmulation(): Boolean = PspNativeCore.ensureBridgeLoaded() && PspNativeCore.resetEmulator()
    fun sendTouchInput(x: Float, y: Float, data: Int, pointerId: Int): Boolean =
        PspNativeCore.ensureBridgeLoaded() && PspNativeCore.sendTouchInput(x, y, data, pointerId)

    fun verifyJniLibraryJson(context: Context): String {
        val nativeLibDir = context.applicationInfo?.nativeLibraryDir
        val apkSourceDir = context.applicationInfo?.sourceDir
        val libLoaded = ensureCoreLoaded(forceRetry = true, nativeLibDir = nativeLibDir)
        val bridgeLoaded = PspNativeCore.ensureBridgeLoaded(forceRetry = true)
        if (bridgeLoaded && !nativeLibDir.isNullOrBlank()) {
            runCatching { PspNativeCore.setNativeLibDir(nativeLibDir) }
        }
        if (bridgeLoaded && !apkSourceDir.isNullOrBlank()) {
            runCatching { PspNativeCore.setApkSourceDir(apkSourceDir) }
        }
        val diag = if (bridgeLoaded) {
            runCatching {
                JSONObject(PspNativeCore.retryLoadLibraryJson(nativeLibDir.orEmpty()))
            }.getOrNull()
        } else null
        val bindingPresent = hasClass(PPSSPP_NATIVE_APP_CLASS)
        val jniOnLoadFound = diag?.optBoolean("jniOnLoadFound", false) ?: false
        val nativeAppSymbols = diag?.optInt("jniNativeAppSymbols", 0) ?: 0
        val jniFunctionsReady = diag?.optBoolean("jniFunctionsReady", false) ?: false
        val ok = libLoaded && bridgeLoaded && bindingPresent && jniOnLoadFound && jniFunctionsReady
        return JSONObject()
            .put("ok", ok)
            .put("nativeLibLoaded", libLoaded)
            .put("nativeBridgeLoaded", bridgeLoaded)
            .put("nativeBindingPresent", bindingPresent)
            .put("jniOnLoadFound", jniOnLoadFound)
            .put("jniNativeAppSymbols", nativeAppSymbols)
            .put("missingJniSymbols", diag?.optJSONArray("missingJniSymbols") ?: JSONArray())
            .put("loadedAbi", loadedAbi ?: JSONObject.NULL)
            .put("deviceAbi", detectProcessAbi())
            .put("loadedLibPath", diag?.optString("loadedLibPath").orEmpty().ifBlank { nativeLibDir ?: "" })
            .put("error", if (ok) JSONObject.NULL else (loadError ?: diag?.optString("lastError")?.takeIf { it.isNotBlank() } ?: PspNativeCore.getBridgeLoadError() ?: "libppsspp_jni.so atau simbol JNI tidak lengkap."))
            .put("checkedAtMs", System.currentTimeMillis())
            .toString()
    }

    fun scanPpssppFilesJson(context: Context): String = getStatusJson(context, forceRetry = false)

    fun verifyAssetsJson(context: Context): String = PspAssetsManager.buildVerifyAssetsJson(context, attemptRepair = false)

    fun repairMissingAssetsJson(context: Context): String = PspAssetsManager.buildVerifyAssetsJson(context, attemptRepair = true)

    fun restartCoreJson(context: Context): String {
        runCatching { stopEmulation() }
        retryCoreInitialization(context)
        return getStatusJson(context, forceRetry = false)
    }

    fun runLaunchTestJson(context: Context): String {
        val status = probeStatus(context, forceRetry = false)
        if (!status.nativeBridgeLoaded) {
            return JSONObject()
                .put("ok", false)
                .put("launchTestPassed", false)
                .put("gameLoaded", false)
                .put("detail", "Bridge native libnexora_native.so belum dimuat.")
                .put("checkedAtMs", System.currentTimeMillis())
                .toString()
        }
        return runCatching {
            val raw = PspNativeCore.runLaunchTestJson()
            val obj = JSONObject(raw)
            obj.put("checkedAtMs", System.currentTimeMillis())
            obj.put("coreAvailable", status.coreAvailable)
            obj.put("deviceAbi", status.deviceAbi)
            obj.put("loadedAbi", status.loadedAbi ?: JSONObject.NULL)
            obj.toString()
        }.getOrElse { err ->
            JSONObject()
                .put("ok", false)
                .put("launchTestPassed", false)
                .put("gameLoaded", false)
                .put("detail", "Launch test gagal: \${err.message ?: err.javaClass.simpleName}")
                .put("checkedAtMs", System.currentTimeMillis())
                .toString()
        }
    }

    fun validateCoreJson(context: Context): String {
        val jni = JSONObject(verifyJniLibraryJson(context))
        val assets = JSONObject(verifyAssetsJson(context))
        val statusObj = JSONObject(getStatusJson(context, forceRetry = false))
        val launchTest = JSONObject(runLaunchTestJson(context))
        val ok = statusObj.optBoolean("coreAvailable", false) &&
            jni.optBoolean("ok", false) &&
            assets.optBoolean("ok", false) &&
            launchTest.optBoolean("launchTestPassed", false)
        return JSONObject()
            .put("ok", ok)
            .put("coreAvailable", statusObj.optBoolean("coreAvailable", false))
            .put("coreState", statusObj.optString("coreState", "CORE NOT AVAILABLE"))
            .put("jni", jni)
            .put("assets", assets)
            .put("status", statusObj)
            .put("launchTest", launchTest)
            .put("checkedAtMs", System.currentTimeMillis())
            .toString()
    }

    fun saveState(slot: Int): Boolean = PspNativeCore.ensureBridgeLoaded() && PspNativeCore.saveState(slot)
    fun loadState(slot: Int): Boolean = PspNativeCore.ensureBridgeLoaded() && PspNativeCore.loadState(slot)
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspEmulatorConfig.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Generator & penulis konfigurasi ppsspp.ini nyata untuk emulator PSP terintegrasi (preset performa, grafis, texture scaling, compatibility, audio, auto-save, dan kontrol virtual).',
    content: `package com.nexora.system.pshub

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Menerjemahkan konfigurasi JSON dari UI NEXORA PLAYSTATION HUB menjadi
 * file PSP/SYSTEM/ppsspp.ini nyata di penyimpanan privat aplikasi.
 */
object PspEmulatorConfig {

    data class ConfigValues(
        val preset: String = "balanced",
        val renderingResolution: Int = 2,
        val frameskipping: Int = 0,
        val autoFrameskip: Boolean = true,
        val textureFiltering: String = "Auto",
        val anisotropicFiltering: Int = 4,
        val textureScalingLevel: Int = 1,
        val textureScalingType: String = "xBRZ",
        val deposterize: Boolean = false,
        val vsyncEnabled: Boolean = true,
        val renderingBackend: String = "Vulkan",
        val displayScaling: String = "Fit",
        val bufferedRendering: Boolean = true,
        val hardwareTransform: Boolean = true,
        val softwareSkinning: Boolean = true,
        val lazyTextureCaching: Boolean = false,
        val splineBezierQuality: Int = 2,
        val audioEnabled: Boolean = true,
        val audioVolume: Int = 85,
        val audioBackend: String = "Auto",
        val audioLatency: String = "Medium",
        val saveStateSlot: Int = 0,
        val autoSaveState: Boolean = false,
        val showFpsCounter: Boolean = true,
        val hideTouchControls: Boolean = false,
        val touchOpacityPct: Int = 70,
        val touchLayout: String = "standard",
        val analogSensitivity: Float = 1.0f,
        val deadzonePct: Int = 12,
        val vibrationEnabled: Boolean = true,
    )

    fun parseConfig(rawJson: String?, vulkanSupported: Boolean): ConfigValues {
        val obj = runCatching {
            if (rawJson.isNullOrBlank()) JSONObject() else JSONObject(rawJson)
        }.getOrDefault(JSONObject())

        val requestedBackend = obj.optString("renderingBackend", "Vulkan")
        val safeBackend = if (requestedBackend == "Vulkan" && !vulkanSupported) "OpenGL" else requestedBackend

        return ConfigValues(
            preset = obj.optString("preset", "balanced"),
            renderingResolution = obj.optInt("renderingResolution", 2).coerceIn(1, 4),
            frameskipping = obj.optInt("frameskipping", 0).coerceIn(0, 5),
            autoFrameskip = obj.optBoolean("autoFrameskip", true),
            textureFiltering = obj.optString("textureFiltering", "Auto"),
            anisotropicFiltering = obj.optInt("anisotropicFiltering", 4),
            textureScalingLevel = obj.optInt("textureScalingLevel", 1).coerceIn(1, 5),
            textureScalingType = obj.optString("textureScalingType", "xBRZ"),
            deposterize = obj.optBoolean("deposterize", false),
            vsyncEnabled = obj.optBoolean("vsyncEnabled", true),
            renderingBackend = safeBackend,
            displayScaling = obj.optString("displayScaling", "Fit"),
            bufferedRendering = obj.optBoolean("bufferedRendering", true),
            hardwareTransform = obj.optBoolean("hardwareTransform", true),
            softwareSkinning = obj.optBoolean("softwareSkinning", true),
            lazyTextureCaching = obj.optBoolean("lazyTextureCaching", false),
            splineBezierQuality = obj.optInt("splineBezierQuality", 2).coerceIn(0, 2),
            audioEnabled = obj.optBoolean("audioEnabled", true),
            audioVolume = obj.optInt("audioVolume", 85).coerceIn(0, 100),
            audioBackend = obj.optString("audioBackend", "Auto"),
            audioLatency = obj.optString("audioLatency", "Medium"),
            saveStateSlot = obj.optInt("saveStateSlot", 0).coerceIn(0, 4),
            autoSaveState = obj.optBoolean("autoSaveState", false),
            showFpsCounter = obj.optBoolean("showFpsCounter", true),
            hideTouchControls = obj.optBoolean("hideTouchControls", false),
            touchOpacityPct = obj.optInt("touchOpacityPct", 70).coerceIn(10, 100),
            touchLayout = obj.optString("touchLayout", "standard"),
            analogSensitivity = obj.optDouble("analogSensitivity", 1.0).toFloat().coerceIn(0.5f, 2.0f),
            deadzonePct = obj.optInt("deadzonePct", 12).coerceIn(0, 40),
            vibrationEnabled = obj.optBoolean("vibrationEnabled", true),
        )
    }

    fun applyPresetToJson(rawJson: String?, presetId: String): String {
        val obj = runCatching {
            if (rawJson.isNullOrBlank()) JSONObject() else JSONObject(rawJson)
        }.getOrDefault(JSONObject())

        when (presetId) {
            "battery_saver" -> obj
                .put("preset", "battery_saver")
                .put("renderingResolution", 1)
                .put("frameskipping", 1)
                .put("autoFrameskip", true)
                .put("textureFiltering", "Nearest")
                .put("anisotropicFiltering", 0)
                .put("textureScalingLevel", 1)
                .put("deposterize", false)
                .put("vsyncEnabled", true)
                .put("bufferedRendering", true)
                .put("softwareSkinning", true)
                .put("lazyTextureCaching", true)
                .put("splineBezierQuality", 0)

            "performance" -> obj
                .put("preset", "performance")
                .put("renderingResolution", 1)
                .put("frameskipping", 1)
                .put("autoFrameskip", true)
                .put("textureFiltering", "Linear")
                .put("anisotropicFiltering", 0)
                .put("textureScalingLevel", 1)
                .put("deposterize", false)
                .put("vsyncEnabled", false)
                .put("bufferedRendering", false)
                .put("hardwareTransform", true)
                .put("softwareSkinning", true)
                .put("lazyTextureCaching", true)
                .put("splineBezierQuality", 0)

            "high_graphics" -> obj
                .put("preset", "high_graphics")
                .put("renderingResolution", 3)
                .put("frameskipping", 0)
                .put("autoFrameskip", false)
                .put("textureFiltering", "Linear")
                .put("anisotropicFiltering", 16)
                .put("textureScalingLevel", 2)
                .put("textureScalingType", "xBRZ")
                .put("deposterize", true)
                .put("vsyncEnabled", true)
                .put("bufferedRendering", true)
                .put("softwareSkinning", true)
                .put("lazyTextureCaching", false)
                .put("splineBezierQuality", 2)

            else -> obj
                .put("preset", "balanced")
                .put("renderingResolution", 2)
                .put("frameskipping", 0)
                .put("autoFrameskip", true)
                .put("textureFiltering", "Auto")
                .put("anisotropicFiltering", 4)
                .put("textureScalingLevel", 1)
                .put("deposterize", false)
                .put("vsyncEnabled", true)
                .put("bufferedRendering", true)
                .put("softwareSkinning", true)
                .put("lazyTextureCaching", false)
                .put("splineBezierQuality", 1)
        }
        return obj.toString()
    }

    fun buildIniContent(cfg: ConfigValues): String {
        val backendCode = if (cfg.renderingBackend == "Vulkan") 3 else 0
        val filterCode = when (cfg.textureFiltering) {
            "Nearest" -> 2
            "Linear" -> 3
            else -> 1
        }
        val afLevel = when (cfg.anisotropicFiltering) {
            0 -> 0
            2 -> 1
            4 -> 2
            8 -> 3
            else -> 4
        }
        val texScaleTypeCode = when (cfg.textureScalingType) {
            "Hybrid" -> 1
            "Bicubic" -> 2
            "HybridBicubic" -> 3
            else -> 0 // xBRZ
        }
        val audioBackendCode = when (cfg.audioBackend) {
            "OpenSL ES" -> 1
            "AAudio" -> 2
            else -> 0
        }
        val audioLatencyCode = when (cfg.audioLatency) {
            "Low" -> 0
            "High" -> 2
            else -> 1
        }
        val globalVolume = Math.round(cfg.audioVolume * 0.1f).coerceIn(0, 10)
        val deadzoneValue = String.format(java.util.Locale.US, "%.2f", cfg.deadzonePct / 100.0)
        val sensitivityValue = String.format(java.util.Locale.US, "%.2f", cfg.analogSensitivity)

        return buildString {
            appendLine("# Generated by NEXORA Integrated PSP Emulator (PPSSPP GPL-2.0-or-later)")
            appendLine("# Preset: \${cfg.preset}")
            appendLine("[Graphics]")
            appendLine("GraphicsBackend = $backendCode (\${cfg.renderingBackend})")
            appendLine("InternalResolution = \${cfg.renderingResolution}")
            appendLine("RenderingMode = \${if (cfg.bufferedRendering) 1 else 0}")
            appendLine("FrameSkip = \${cfg.frameskipping}")
            appendLine("AutoFrameSkip = \${if (cfg.autoFrameskip) "True" else "False"}")
            appendLine("TextureFiltering = $filterCode")
            appendLine("AnisotropyLevel = $afLevel")
            appendLine("TexScalingLevel = \${cfg.textureScalingLevel}")
            appendLine("TexScalingType = $texScaleTypeCode")
            appendLine("TexDeposterize = \${if (cfg.deposterize) "True" else "False"}")
            appendLine("VSyncInterval = \${if (cfg.vsyncEnabled) "True" else "False"}")
            appendLine("HardwareTransform = \${if (cfg.hardwareTransform) "True" else "False"}")
            appendLine("SoftwareSkinning = \${if (cfg.softwareSkinning) "True" else "False"}")
            appendLine("LazyTextureCaching = \${if (cfg.lazyTextureCaching) "True" else "False"}")
            appendLine("SplineBezierQuality = \${cfg.splineBezierQuality}")
            appendLine("ShowFPSCounter = \${if (cfg.showFpsCounter) 1 else 0}")
            appendLine("DisplayStretch = \${if (cfg.displayScaling == "Stretch") "True" else "False"}")
            appendLine()
            appendLine("[Sound]")
            appendLine("Enable = \${if (cfg.audioEnabled) "True" else "False"}")
            appendLine("GlobalVolume = $globalVolume")
            appendLine("AudioBackend = $audioBackendCode")
            appendLine("AudioLatency = $audioLatencyCode")
            appendLine()
            appendLine("[Control]")
            appendLine("ShowTouchControls = \${if (cfg.hideTouchControls) "False" else "True"}")
            appendLine("TouchButtonOpacity = \${cfg.touchOpacityPct}")
            appendLine("AnalogDeadzone = $deadzoneValue")
            appendLine("AnalogSensitivity = $sensitivityValue")
            appendLine("HapticFeedback = \${if (cfg.vibrationEnabled) "True" else "False"}")
            appendLine()
            appendLine("[General]")
            appendLine("StateSlot = \${cfg.saveStateSlot}")
            appendLine("AutoLoadSaveState = \${if (cfg.autoSaveState) 1 else 0}")
        }
    }

    fun writeToPspSystemDir(context: Context, rawSettingsJson: String?): File? {
        return runCatching {
            val pspRoot = PspNativeBridge.getPspRootDir(context)
            val iniFile = File(pspRoot, "SYSTEM/ppsspp.ini")
            val cfg = parseConfig(rawSettingsJson, PspNativeBridge.isVulkanSupported(context))
            iniFile.writeText(buildIniContent(cfg), Charsets.UTF_8)
            iniFile
        }.getOrNull()
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspSaveManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Manajer Save State (slot 1–5), Save Data (PSP/SAVEDATA), Auto Save, serta Backup & Restore ZIP berbasis SAF dengan proteksi Zip-Slip.',
    content: `package com.nexora.system.pshub

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/**
 * Mengelola seluruh data simpanan PSP milik pengguna di penyimpanan internal
 * aplikasi (filesDir/ppsspp/PSP/) dan backup/restore aman lewat SAF URI.
 */
class PspSaveManager(private val context: Context) {

    companion object {
        private const val MAX_RESTORE_BYTES = 512L * 1024L * 1024L
        private const val MAX_RESTORE_ENTRIES = 2000
    }

    private fun pspRoot(): File = PspNativeBridge.getPspRootDir(context)

    fun listSaveOverviewJson(): String {
        val root = pspRoot()
        val stateDir = File(root, "PPSSPP_STATE")
        val saveDataDir = File(root, "SAVEDATA")

        val stateArr = JSONArray()
        stateDir.listFiles()?.sortedByDescending { it.lastModified() }?.forEach { f ->
            if (f.isFile && (f.name.endsWith(".ppst") || f.name.endsWith(".jpg"))) {
                stateArr.put(
                    JSONObject()
                        .put("name", f.name)
                        .put("sizeBytes", f.length())
                        .put("updatedAtMs", f.lastModified())
                )
            }
        }

        val dataArr = JSONArray()
        saveDataDir.listFiles()?.sortedByDescending { it.lastModified() }?.forEach { dir ->
            if (dir.isDirectory) {
                val totalBytes = dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                dataArr.put(
                    JSONObject()
                        .put("folderName", dir.name)
                        .put("sizeBytes", totalBytes)
                        .put("updatedAtMs", dir.lastModified())
                )
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("saveStates", stateArr)
            .put("saveDataFolders", dataArr)
            .put("storagePath", root.absolutePath)
            .toString()
    }

    fun backupToSafUri(destUri: Uri): String {
        return try {
            val root = pspRoot()
            val folders = listOf("PPSSPP_STATE", "SAVEDATA", "SYSTEM")
            var fileCount = 0
            context.contentResolver.openOutputStream(destUri)?.use { os ->
                ZipOutputStream(BufferedOutputStream(os)).use { zos ->
                    for (folder in folders) {
                        val baseDir = File(root, folder)
                        if (!baseDir.exists()) continue
                        baseDir.walkTopDown().filter { it.isFile }.forEach { file ->
                            val relPath = "\$folder/\${file.relativeTo(baseDir).path.replace('\\\\', '/')}"
                            val entry = ZipEntry(relPath)
                            zos.putNextEntry(entry)
                            FileInputStream(file).use { fis -> fis.copyTo(zos) }
                            zos.closeEntry()
                            fileCount++
                        }
                    }
                }
            } ?: return JSONObject()
                .put("ok", false)
                .put("message", "Tidak dapat membuka lokasi backup SAF.")
                .toString()

            JSONObject()
                .put("ok", true)
                .put("fileCount", fileCount)
                .put("message", "Backup selesai ($fileCount file disimpan).")
                .toString()
        } catch (err: Exception) {
            JSONObject()
                .put("ok", false)
                .put("message", "Gagal membuat backup save data: \${err.message ?: "kesalahan I/O"}")
                .toString()
        }
    }

    /**
     * Memulihkan arsip backup ZIP save data dengan perlindungan Zip-Slip,
     * batas jumlah file, dan batas ukuran ekstraksi.
     */
    fun restoreFromSafUri(srcUri: Uri): String {
        return try {
            val root = pspRoot().canonicalFile
            var totalBytes = 0L
            var entryCount = 0
            val allowedRoots = setOf("PPSSPP_STATE", "SAVEDATA", "SYSTEM")

            context.contentResolver.openInputStream(srcUri)?.use { ins ->
                ZipInputStream(BufferedInputStream(ins)).use { zis ->
                    var entry = zis.nextEntry
                    while (entry != null) {
                        if (!entry.isDirectory) {
                            entryCount++
                            if (entryCount > MAX_RESTORE_ENTRIES) {
                                throw SecurityException("Arsip backup melebihi batas jumlah file.")
                            }
                            val cleanName = entry.name.replace('\\\\', '/').trimStart('/')
                            val topFolder = cleanName.substringBefore('/')
                            if (topFolder !in allowedRoots || cleanName.contains("..")) {
                                zis.closeEntry()
                                entry = zis.nextEntry
                                continue
                            }
                            val target = File(root, cleanName).canonicalFile
                            if (!target.path.startsWith(root.path + File.separator)) {
                                throw SecurityException("Entri arsip tidak valid (path traversal).")
                            }
                            target.parentFile?.mkdirs()
                            FileOutputStream(target).use { fos ->
                                val buf = ByteArray(8192)
                                while (true) {
                                    val r = zis.read(buf)
                                    if (r <= 0) break
                                    totalBytes += r
                                    if (totalBytes > MAX_RESTORE_BYTES) {
                                        throw SecurityException("Ukuran backup melebihi batas keamanan 512 MB.")
                                    }
                                    fos.write(buf, 0, r)
                                }
                            }
                        }
                        zis.closeEntry()
                        entry = zis.nextEntry
                    }
                }
            } ?: return JSONObject()
                .put("ok", false)
                .put("message", "Tidak dapat membaca file backup SAF.")
                .toString()

            JSONObject()
                .put("ok", true)
                .put("restoredFiles", entryCount)
                .put("message", "Restore selesai ($entryCount file dipulihkan).")
                .toString()
        } catch (err: SecurityException) {
            JSONObject()
                .put("ok", false)
                .put("message", err.message ?: "File backup ditolak oleh validasi keamanan.")
                .toString()
        } catch (err: Exception) {
            JSONObject()
                .put("ok", false)
                .put("message", "Gagal memulihkan backup: \${err.message ?: "arsip rusak"}")
                .toString()
        }
    }

    fun deleteSaveState(fileName: String): Boolean {
        if (fileName.contains('/') || fileName.contains('\\\\') || fileName.contains("..")) return false
        val file = File(File(pspRoot(), "PPSSPP_STATE"), fileName)
        return file.isFile && file.delete()
    }

    fun computeSha256(file: File): String? {
        return runCatching {
            val md = MessageDigest.getInstance("SHA-256")
            FileInputStream(file).use { fis ->
                val buf = ByteArray(8192)
                while (true) {
                    val r = fis.read(buf)
                    if (r <= 0) break
                    md.update(buf, 0, r)
                }
            }
            md.digest().joinToString("") { "%02x".format(it) }
        }.getOrNull()
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PpssppIntegrationManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Manajer peluncuran emulator PSP terintegrasi (in-process) melalui PspEmulatorActivity tanpa Intent aplikasi eksternal PPSSPP.',
    content: `package com.nexora.system.pshub

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONObject

/**
 * Mengelola status dan peluncuran game PSP secara in-process di dalam NEXORA.
 * TIDAK menjalankan aplikasi PPSSPP eksternal via Intent.
 */
class PpssppIntegrationManager(private val context: Context) {

    data class PpssppStatus(
        val installed: Boolean,
        val packageName: String?,
        val edition: String,
        val versionName: String?,
        val supportedAbis: List<String>,
        val loadedAbi: String?,
        val vulkanSupported: Boolean,
        val gles3Supported: Boolean,
    )

    companion object {
        const val INTEGRATED_ACTIVITY_CLASS = "com.nexora.desktop.psp.PspEmulatorActivity"
        const val EXTRA_GAME_URI = "nexora.psp.GAME_URI"
        const val EXTRA_GAME_TITLE = "nexora.psp.GAME_TITLE"
        const val EXTRA_GAME_ID = "nexora.psp.GAME_ID"
        const val EXTRA_SETTINGS_JSON = "nexora.psp.SETTINGS_JSON"
        const val UPSTREAM_REPO_URL = PspNativeBridge.PPSSPP_UPSTREAM_REPO

        val SUPPORTED_EXTENSIONS = setOf("iso", "cso", "pbp", "elf", "prx")
    }

    fun detectInstalledPpsspp(): PpssppStatus {
        val core = PspNativeBridge.probeStatus(context)
        return PpssppStatus(
            installed = core.coreAvailable,
            packageName = context.packageName,
            edition = if (core.coreAvailable) {
                "PPSSPP Integrated (\${core.coreVersion})"
            } else {
                "Core Belum Dikompilasi"
            },
            versionName = core.coreVersion,
            supportedAbis = core.supportedAbis,
            loadedAbi = core.loadedAbi,
            vulkanSupported = core.vulkanSupported,
            gles3Supported = core.gles3Supported,
        )
    }

    fun getStatusJson(): String = PspNativeBridge.getStatusJson(context, forceRetry = false)

    fun retryCoreInitializationJson(): String {
        PspNativeBridge.retryCoreInitialization(context)
        return PspNativeBridge.getStatusJson(context, forceRetry = false)
    }

    fun scanPpssppFilesJson(): String = PspNativeBridge.scanPpssppFilesJson(context)

    fun verifyJniLibraryJson(): String = PspNativeBridge.verifyJniLibraryJson(context)

    fun verifyAssetsJson(): String = PspNativeBridge.verifyAssetsJson(context)

    fun repairMissingAssetsJson(): String = PspNativeBridge.repairMissingAssetsJson(context)

    fun restartCoreJson(): String = PspNativeBridge.restartCoreJson(context)

    fun validateCoreJson(): String = PspNativeBridge.validateCoreJson(context)

    fun runLaunchTestJson(): String = PspNativeBridge.runLaunchTestJson(context)

    /**
     * Meluncurkan game PSP milik pengguna di dalam proses NEXORA (PspEmulatorActivity).
     * Jika libppsspp_jni.so belum dikompilasi ke APK ini, mengembalikan status jujur
     * tanpa membuka aplikasi eksternal dan tanpa simulasi palsu.
     */
    fun launchGameUri(
        rawUri: String,
        gameTitle: String? = null,
        gameId: String? = null,
        settingsJson: String? = null,
    ): String {
        val core = PspNativeBridge.probeStatus(context)
        if (!core.coreAvailable) {
            return JSONObject()
                .put("ok", false)
                .put("coreState", core.coreState)
                .put("reason", core.reason ?: "native_core_not_bundled")
                .put(
                    "message",
                    "CORE NOT AVAILABLE — " + (core.technicalError
                        ?: "Core native PPSSPP (\${core.coreVersion}) belum dikemas pada APK ini. Pasang APK terbaru dari workflow GitHub Actions 'nexora-debug-ota.yml', 'nexora-android-build.yml', atau 'nexora-psp-build.yml' (arm64-v8a & armeabi-v7a).")
                )
                .put("deviceAbi", core.deviceAbi)
                .put("upstreamRepo", UPSTREAM_REPO_URL)
                .toString()
        }

        val trimmed = rawUri.trim()
        if (trimmed.isEmpty()) {
            return JSONObject()
                .put("ok", false)
                .put("reason", "invalid_uri")
                .put("message", "URI game kosong. Pindai ulang folder game melalui SAF.")
                .toString()
        }

        val parsedUri = runCatching { Uri.parse(trimmed) }.getOrNull()
        val scheme = parsedUri?.scheme?.lowercase().orEmpty()
        if (parsedUri == null || (scheme != "content" && scheme != "file")) {
            return JSONObject()
                .put("ok", false)
                .put("reason", "unsupported_scheme")
                .put("message", "Gunakan file game dari pemilih folder SAF (skema content://).")
                .toString()
        }

        // Validasi header ISO/CSO/PBP/ELF nyata sebelum memulai emulator.
        val validation = PspGameValidator.validateUri(context, parsedUri, gameTitle ?: trimmed)
        if (!validation.valid) {
            return JSONObject()
                .put("ok", false)
                .put("reason", "invalid_game_file")
                .put("message", validation.error ?: "File game PSP tidak valid atau rusak.")
                .toString()
        }

        // Tulis ppsspp.ini nyata sebelum masuk ke Activity emulator.
        val iniFile = PspEmulatorConfig.writeToPspSystemDir(context, settingsJson)

        val intent = Intent().apply {
            setClassName(context.packageName, INTEGRATED_ACTIVITY_CLASS)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            putExtra(EXTRA_GAME_URI, trimmed)
            putExtra(EXTRA_GAME_TITLE, gameTitle ?: "PSP Game")
            putExtra(EXTRA_GAME_ID, gameId ?: "")
            putExtra(EXTRA_SETTINGS_JSON, settingsJson ?: "{}")
            data = parsedUri
        }

        return try {
            context.startActivity(intent)
            JSONObject()
                .put("ok", true)
                .put("coreMode", "integrated")
                .put("loadedAbi", core.loadedAbi ?: JSONObject.NULL)
                .put("iniWritten", iniFile?.absolutePath ?: JSONObject.NULL)
                .put("message", "Membuka \${gameTitle ?: "game PSP"} di emulator terintegrasi NEXORA.")
                .toString()
        } catch (err: Exception) {
            JSONObject()
                .put("ok", false)
                .put("reason", "launch_failed")
                .put("message", "Gagal membuka PspEmulatorActivity: \${err.message ?: "tidak tersedia"}")
                .toString()
        }
    }

    fun openSourceRepository(): Boolean {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(UPSTREAM_REPO_URL)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching {
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun openCoreSettings(): Boolean {
        val core = PspNativeBridge.probeStatus(context)
        if (!core.coreAvailable) return false
        return runCatching {
            val intent = Intent().apply {
                setClassName(context.packageName, INTEGRATED_ACTIVITY_CLASS)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                putExtra("nexora.psp.OPEN_MENU_ONLY", true)
            }
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun getAndroidApiLevel(): Int = Build.VERSION.SDK_INT
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspSafGameScanner.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Pemindai folder game PSP berbasis SAF (ACTION_OPEN_DOCUMENT_TREE) untuk ISO/CSO/PBP/ELF/PRX tanpa menghapus atau memindahkan file pengguna, membaca DISC_ID dan artwork lokal.',
    content: `package com.nexora.system.pshub

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Locale

/**
 * Scanner SAF aman untuk Android 10+ (API 29+). Tidak pernah menggunakan
 * hardcoded path /storage/emulated/0/ dan tidak pernah memodifikasi file asli.
 */
class PspSafGameScanner(private val context: Context) {

    companion object {
        private const val MAX_SCAN_DEPTH = 4
        private const val MAX_GAMES = 250
        private const val MAX_COVER_BYTES = 256 * 1024
        private val DISC_ID_REGEX = Regex("(?:^|[^A-Za-z0-9])((?:ULUS|ULES|UCUS|UCES|ULJM|NPJH|NPUG|NPUH|NPEG|NPEZ|NPUZ|UCAS|ULAS)-?\\\\d{5})(?=[^A-Za-z0-9]|$)", RegexOption.IGNORE_CASE)
    }

    fun takePersistablePermission(treeUri: Uri, flags: Int): Boolean {
        val readFlag = flags and Intent.FLAG_GRANT_READ_URI_PERMISSION
        val effectiveFlag = if (readFlag != 0) readFlag else Intent.FLAG_GRANT_READ_URI_PERMISSION
        return runCatching {
            context.contentResolver.takePersistableUriPermission(treeUri, effectiveFlag)
            true
        }.getOrDefault(false)
    }

    fun scanFolderTreeJson(treeUri: Uri, persisted: Boolean): String {
        val games = mutableListOf<JSONObject>()
        val coversByStem = mutableMapOf<String, Uri>()
        val rawFiles = mutableListOf<Triple<Uri, String, Long>>()
        val seenDuplicateKeys = mutableSetOf<String>()
        var duplicateCount = 0

        try {
            val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
            collectEntries(treeUri, rootDocId, 0, rawFiles, coversByStem)
        } catch (err: SecurityException) {
            return JSONObject()
                .put("ok", false)
                .put("status", "permission_denied")
                .put("message", "Izin folder SAF ditolak atau dicabut. Pilih ulang folder game.")
                .put("detail", err.message ?: "")
                .toString()
        } catch (err: Exception) {
            return JSONObject()
                .put("ok", false)
                .put("status", "scan_error")
                .put("message", "Gagal memindai folder game.")
                .put("detail", err.message ?: "")
                .toString()
        }

        for ((fileUri, displayName, sizeBytes) in rawFiles) {
            if (games.size >= MAX_GAMES) break
            val ext = displayName.substringAfterLast('.', "").lowercase(Locale.ROOT)
            if (ext !in PpssppIntegrationManager.SUPPORTED_EXTENSIONS) continue

            val stem = displayName.substringBeforeLast('.', displayName)
            val normalizedTitle = stem.replace('_', ' ').replace(Regex("\\\\s+"), " ").trim()
            val headerDiscId = readIsoDiscId(fileUri, ext)
            val fallbackDiscId = DISC_ID_REGEX.find(displayName)?.groupValues?.getOrNull(1)?.uppercase(Locale.ROOT)?.replace("-", "")
            val gameId = headerDiscId ?: fallbackDiscId ?: ""

            val dupKey = if (gameId.isNotEmpty()) "id:$gameId" else "fs:\${normalizedTitle.lowercase(Locale.ROOT)}:$sizeBytes"
            val isDuplicate = !seenDuplicateKeys.add(dupKey)
            if (isDuplicate) duplicateCount++

            val coverUri = coversByStem[stem.lowercase(Locale.ROOT)]
            val coverDataUrl = coverUri?.let { readCoverDataUrl(it) }

            games.add(
                JSONObject()
                    .put("uri", fileUri.toString())
                    .put("fileName", displayName)
                    .put("title", normalizedTitle)
                    .put("gameId", if (gameId.isNotEmpty()) gameId else JSONObject.NULL)
                    .put("format", ext.uppercase(Locale.ROOT))
                    .put("sizeBytes", sizeBytes)
                    .put("isDuplicate", isDuplicate)
                    .put("coverDataUrl", coverDataUrl ?: JSONObject.NULL)
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("status", "completed")
            .put("treeUri", treeUri.toString())
            .put("persisted", persisted)
            .put("totalScanned", games.size)
            .put("duplicateCount", duplicateCount)
            .put("games", JSONArray(games))
            .toString()
    }

    private fun collectEntries(
        treeUri: Uri,
        parentDocId: String,
        depth: Int,
        outGames: MutableList<Triple<Uri, String, Long>>,
        outCovers: MutableMap<String, Uri>,
    ) {
        if (depth > MAX_SCAN_DEPTH || outGames.size >= MAX_GAMES * 2) return
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
        )
        context.contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
            val idIdx = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
            val nameIdx = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
            val mimeIdx = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_MIME_TYPE)
            val sizeIdx = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_SIZE)
            while (cursor.moveToNext()) {
                val docId = cursor.getString(idIdx) ?: continue
                val name = cursor.getString(nameIdx) ?: continue
                val mime = cursor.getString(mimeIdx) ?: ""
                val size = if (cursor.isNull(sizeIdx)) 0L else cursor.getLong(sizeIdx)
                val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                    collectEntries(treeUri, docId, depth + 1, outGames, outCovers)
                } else {
                    val ext = name.substringAfterLast('.', "").lowercase(Locale.ROOT)
                    if (ext in setOf("png", "jpg", "jpeg", "webp")) {
                        val stem = name.substringBeforeLast('.', name).lowercase(Locale.ROOT)
                        outCovers.putIfAbsent(stem, docUri)
                    } else if (ext in PpssppIntegrationManager.SUPPORTED_EXTENSIONS) {
                        outGames.add(Triple(docUri, name, size))
                    }
                }
            }
        }
    }

    private fun readIsoDiscId(uri: Uri, ext: String): String? {
        if (ext != "iso") return null
        return runCatching {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val buf = ByteArray(128 * 1024)
                var readTotal = 0
                while (readTotal < buf.size) {
                    val r = stream.read(buf, readTotal, buf.size - readTotal)
                    if (r <= 0) break
                    readTotal += r
                }
                val text = String(buf, 0, readTotal, Charsets.ISO_8859_1)
                DISC_ID_REGEX.find(text)?.groupValues?.getOrNull(1)?.uppercase(Locale.ROOT)?.replace("-", "")
            }
        }.getOrNull()
    }

    private fun readCoverDataUrl(uri: Uri): String? {
        return runCatching {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val out = ByteArrayOutputStream()
                val tmp = ByteArray(8192)
                var total = 0
                while (true) {
                    val r = stream.read(tmp)
                    if (r <= 0) break
                    total += r
                    if (total > MAX_COVER_BYTES) return null
                    out.write(tmp, 0, r)
                }
                val mime = context.contentResolver.getType(uri) ?: "image/png"
                val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                "data:$mime;base64,$b64"
            }
        }.getOrNull()
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PsHubLibraryStore.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Penyimpanan lokal SharedPreferences JSON untuk library game PSP, folder SAF tersimpan, pengaturan emulator terintegrasi, dan profil controller.',
    content: `package com.nexora.system.pshub

import android.content.Context

class PsHubLibraryStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    companion object {
        private const val PREFS_NAME = "nexora_pshub_store_v1"
        private const val KEY_LIBRARY_JSON = "library_json"
        private const val KEY_SETTINGS_JSON = "ppsspp_settings_json"
        private const val KEY_CONTROLLER_JSON = "ppsspp_controller_json"
        private const val KEY_LAST_TREE_URI = "last_tree_uri"
    }

    fun getLibraryJson(): String = prefs.getString(KEY_LIBRARY_JSON, "[]") ?: "[]"

    fun saveLibraryJson(rawJson: String): Boolean {
        return runCatching {
            prefs.edit().putString(KEY_LIBRARY_JSON, rawJson).apply()
            true
        }.getOrDefault(false)
    }

    fun getSettingsJson(): String = prefs.getString(KEY_SETTINGS_JSON, "{}") ?: "{}"

    fun saveSettingsJson(rawJson: String): Boolean {
        return runCatching {
            prefs.edit().putString(KEY_SETTINGS_JSON, rawJson).apply()
            true
        }.getOrDefault(false)
    }

    fun getControllerProfileJson(): String = prefs.getString(KEY_CONTROLLER_JSON, "{}") ?: "{}"

    fun saveControllerProfileJson(rawJson: String): Boolean {
        return runCatching {
            prefs.edit().putString(KEY_CONTROLLER_JSON, rawJson).apply()
            true
        }.getOrDefault(false)
    }

    fun getLastTreeUri(): String = prefs.getString(KEY_LAST_TREE_URI, "") ?: ""

    fun saveLastTreeUri(uri: String) {
        prefs.edit().putString(KEY_LAST_TREE_URI, uri).apply()
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/psp/PspEmulatorActivity.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Activity fullscreen in-process dengan pipeline Play 7-langkah nyata: validasi game, init native core, buat SurfaceView & attachSurface, loadGame FD, init audio, kontrol touchscreen interaktif, dan frame loop emulasi.',
    content: `package com.nexora.desktop.psp

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.nexora.system.pshub.PpssppIntegrationManager
import com.nexora.system.pshub.PspEmulatorConfig
import com.nexora.system.pshub.PspGameValidator
import com.nexora.system.pshub.PspNativeBridge
import com.nexora.system.pshub.PspNativeCore
import com.nexora.system.pshub.PsHubLibraryStore
import java.util.concurrent.atomic.AtomicBoolean

class PspEmulatorActivity : ComponentActivity(), SurfaceHolder.Callback {

    companion object {
        private const val BTN_UP = 1 shl 0
        private const val BTN_DOWN = 1 shl 1
        private const val BTN_LEFT = 1 shl 2
        private const val BTN_RIGHT = 1 shl 3
        private const val BTN_CROSS = 1 shl 4
        private const val BTN_CIRCLE = 1 shl 5
        private const val BTN_SQUARE = 1 shl 6
        private const val BTN_TRIANGLE = 1 shl 7
        private const val BTN_L = 1 shl 8
        private const val BTN_R = 1 shl 9
        private const val BTN_START = 1 shl 10
        private const val BTN_SELECT = 1 shl 11
    }

    private lateinit var store: PsHubLibraryStore
    private lateinit var config: PspEmulatorConfig.ConfigValues
    private var gameUri: Uri? = null
    private var gameTitle: String = "PSP Game"
    private var gameFormat: String = "ISO"
    private var gamePfd: ParcelFileDescriptor? = null
    private var touchControlsVisible: Boolean = true
    private var hudOverlay: LinearLayout? = null
    private var touchLayer: FrameLayout? = null
    private var surfaceView: SurfaceView? = null
    private var statusBadge: TextView? = null

    private val emulationRunning = AtomicBoolean(false)
    private val buttonMask = java.util.concurrent.atomic.AtomicInteger(0)
    private var renderThread: Thread? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        applyImmersiveSystemBars()

        store = PsHubLibraryStore(this)
        val settingsJson = intent.getStringExtra(PpssppIntegrationManager.EXTRA_SETTINGS_JSON)
            ?: store.getSettingsJson()
        config = PspEmulatorConfig.parseConfig(settingsJson, PspNativeBridge.isVulkanSupported(this))
        touchControlsVisible = !config.hideTouchControls
        gameTitle = intent.getStringExtra(PpssppIntegrationManager.EXTRA_GAME_TITLE) ?: "PSP Game"
        gameUri = intent.getStringExtra(PpssppIntegrationManager.EXTRA_GAME_URI)
            ?.takeIf { it.isNotBlank() }
            ?.let { runCatching { Uri.parse(it) }.getOrNull() }
            ?: intent.data

        // 1. Runtime Validation: pastikan CORE READY sebelum masuk ke surface
        val coreStatus = PspNativeBridge.probeStatus(this)
        if (!coreStatus.coreAvailable) {
            setContentView(buildHonestUnavailableView(coreStatus, null))
            return
        }

        // 2. Validasi file game (ISO/CSO/PBP/ELF) sebelum init emulator
        val uri = gameUri
        val openMenuOnly = intent.getBooleanExtra("nexora.psp.OPEN_MENU_ONLY", false)
        if (!openMenuOnly && uri != null) {
            val validation = PspGameValidator.validateUri(this, uri, gameTitle)
            if (!validation.valid) {
                setContentView(
                    buildHonestUnavailableView(
                        coreStatus,
                        validation.error ?: "File game PSP tidak valid atau rusak."
                    )
                )
                return
            }
            gameFormat = validation.format
        }

        // Tulis ppsspp.ini nyata & kirim konfigurasi grafis/audio ke native core
        PspEmulatorConfig.writeToPspSystemDir(this, settingsJson)
        applyNativeSettings()

        // 3. Buat SurfaceView rendering + overlay kontrol touchscreen
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#040818"))
        }

        val sv = SurfaceView(this).apply {
            holder.addCallback(this@PspEmulatorActivity)
        }
        surfaceView = sv
        root.addView(
            sv,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        val controls = buildVirtualControlsLayer()
        touchLayer = controls
        controls.visibility = if (touchControlsVisible) View.VISIBLE else View.GONE
        root.addView(
            controls,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val menuToggle = Button(this).apply {
            text = "NEXORA MENU"
            textSize = 11f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.argb(180, 12, 34, 84))
            setOnClickListener {
                hudOverlay?.visibility = if (hudOverlay?.visibility == View.VISIBLE) View.GONE else View.VISIBLE
            }
        }
        val badge = TextView(this).apply {
            text = "  CORE READY (\${coreStatus.loadedAbi ?: coreStatus.deviceAbi})"
            textSize = 11f
            setTextColor(Color.parseColor("#6EE7B7"))
        }
        statusBadge = badge
        topBar.addView(menuToggle)
        topBar.addView(badge)
        root.addView(
            topBar,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.CENTER_HORIZONTAL
            ).apply { topMargin = 14 }
        )

        val hud = buildQuickHudOverlay(coreStatus.loadedAbi ?: coreStatus.deviceAbi)
        hudOverlay = hud
        hud.visibility = View.GONE
        root.addView(
            hud,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
        )

        setContentView(root)

        // Jika PpssppActivity resmi tertanam in-process, teruskan URI game langsung.
        if (coreStatus.embeddedActivityPresent && uri != null && !openMenuOnly) {
            runCatching {
                val inner = Intent().apply {
                    setClassName(packageName, PspNativeBridge.PPSSPP_EMBEDDED_ACTIVITY_CLASS)
                    action = Intent.ACTION_VIEW
                    setDataAndType(uri, "application/octet-stream")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    putExtra("org.ppsspp.ppsspp.Args", uri.toString())
                }
                startActivity(inner)
            }
        }
    }

    private fun applyNativeSettings() {
        if (!PspNativeCore.ensureBridgeLoaded()) return
        val filterCode = when (config.textureFiltering) {
            "Nearest" -> 2
            "Linear" -> 3
            else -> 1
        }
        PspNativeCore.setGraphicsSettings(
            backend = config.renderingBackend,
            resolutionScale = config.renderingResolution,
            frameskip = config.frameskipping,
            autoFrameskip = config.autoFrameskip,
            vsync = config.vsyncEnabled,
            bufferedRendering = config.bufferedRendering,
            textureFiltering = filterCode,
            anisotropicLevel = config.anisotropicFiltering,
            textureScaleLevel = config.textureScalingLevel,
            showFps = config.showFpsCounter,
        )
        PspNativeCore.setAudioSettings(
            enabled = config.audioEnabled,
            volumePct = config.audioVolume,
            backend = config.audioBackend,
            latency = config.audioLatency,
        )
    }

    private fun startEmulationPipeline(holder: SurfaceHolder, width: Int, height: Int) {
        val preferVulkan = config.renderingBackend == "Vulkan" && PspNativeBridge.isVulkanSupported(this)
        val initialized = PspNativeBridge.initializeEmulator(this, preferVulkan, width, height)
        if (!initialized) {
            updateStatusBadge("CORE INIT GAGAL", "#FCA5A5")
            return
        }
        applyNativeSettings()

        if (!PspNativeCore.attachSurface(holder.surface, width, height)) {
            updateStatusBadge("SURFACE GAGAL", "#FCA5A5")
            return
        }

        val uri = gameUri ?: return
        gamePfd?.close()
        gamePfd = PspNativeBridge.openReadOnlyFd(this, uri)
        val fd = gamePfd?.fd ?: -1
        if (fd < 0 || !PspNativeBridge.loadGameFd(fd, uri.toString(), gameFormat)) {
            updateStatusBadge("LOAD GAME GAGAL", "#FCA5A5")
            return
        }

        if (!PspNativeBridge.startEmulation()) {
            updateStatusBadge("START EMULASI GAGAL", "#FCA5A5")
            return
        }

        updateStatusBadge("RUNNING · $gameFormat", "#6EE7B7")
        emulationRunning.set(true)
        renderThread?.interrupt()
        renderThread = Thread({
            while (emulationRunning.get() && !Thread.currentThread().isInterrupted) {
                if (!PspNativeCore.stepFrame()) {
                    try {
                        Thread.sleep(16L)
                    } catch (_: InterruptedException) {
                        break
                    }
                }
            }
        }, "NexoraPspRenderLoop").apply { start() }
    }

    private fun updateStatusBadge(text: String, colorHex: String) {
        runOnUiThread {
            statusBadge?.text = "  $text"
            statusBadge?.setTextColor(Color.parseColor(colorHex))
        }
    }

    private fun buildHonestUnavailableView(
        status: PspNativeBridge.CoreStatus,
        overrideError: String?,
    ): View {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#040818"))
            setPadding(48, 48, 48, 48)

            addView(TextView(context).apply {
                text = if (overrideError != null) "Game PSP Tidak Valid" else "CORE NOT AVAILABLE"
                textSize = 21f
                setTextColor(Color.parseColor(if (overrideError != null) "#FDE68A" else "#FCA5A5"))
                gravity = Gravity.CENTER
            })
            addView(TextView(context).apply {
                text = buildString {
                    appendLine()
                    appendLine("Game: $gameTitle")
                    appendLine("ABI Proses: \${status.deviceAbi} (\${if (status.is64BitProcess) "64-bit" else "32-bit"})")
                    appendLine("libppsspp_jni.so: \${if (status.nativeLibLoaded) "OK" else "MISSING"}")
                    appendLine("ABI Match: \${if (status.abiMatched) "OK" else "MISSING"}")
                    appendLine("JNI Bridge: \${if (status.nativeBridgeLoaded && status.jniFunctionsReady && status.nativeBindingPresent) "OK" else "MISSING"}")
                    appendLine("Assets PPSSPP: \${if (status.runtimeAssetsPresent && status.assetsExtracted) "OK" else "MISSING"}")
                    appendLine("Renderer: \${if (status.rendererReady) "OK" else "MISSING"} (Vulkan=\${if (status.vulkanSupported) "Ya" else "Tidak"} · GLES3=\${if (status.gles3Supported) "Ya" else "Tidak"})")
                    appendLine("Core Init: \${if (status.coreInitialized) "OK" else "MISSING"}")
                    appendLine("Error Code: \${status.errorCode ?: "none"}")
                    appendLine()
                    appendLine("Error Teknis: \${overrideError ?: status.technicalError ?: status.reason ?: "native_core_not_bundled"}")
                    appendLine()
                    appendLine("Pasang APK terbaru dari GitHub Actions:")
                    appendLine("nexora-debug-ota.yml / nexora-android-build.yml / nexora-psp-build.yml")
                    appendLine("untuk libppsspp_jni.so (\${status.coreVersion}) + assets/ppsspp/ (\${status.deviceAbi}).")
                }
                textSize = 13f
                setTextColor(Color.parseColor("#CBD5E1"))
                gravity = Gravity.CENTER
            })
            if (overrideError == null) {
                addView(Button(context).apply {
                    text = "Retry & Periksa Ulang Core"
                    setOnClickListener {
                        PspNativeBridge.retryCoreInitialization(this@PspEmulatorActivity)
                        recreate()
                    }
                })
            }
            addView(Button(context).apply {
                text = "Kembali ke PlayStation Hub"
                setOnClickListener { finish() }
            })
        }
    }

    private fun makeTouchButton(label: String, maskBit: Int, alpha: Float, bgRgb: Triple<Int, Int, Int>): Button {
        return Button(this).apply {
            text = label
            textSize = 12f
            setTextColor(Color.argb((alpha * 245).toInt(), 240, 249, 255))
            setBackgroundColor(Color.argb((alpha * 115).toInt(), bgRgb.first, bgRgb.second, bgRgb.third))
            setOnTouchListener { _, event ->
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                        val next = buttonMask.updateAndGet { it or maskBit }
                        PspNativeCore.setControllerInput(next, 0f, 0f, 10)
                        true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_UP -> {
                        val next = buttonMask.updateAndGet { it and maskBit.inv() }
                        PspNativeCore.setControllerInput(next, 0f, 0f, 10)
                        true
                    }
                    else -> false
                }
            }
        }
    }

    private fun buildVirtualControlsLayer(): FrameLayout {
        val alpha = (config.touchOpacityPct / 100f).coerceIn(0.15f, 1f)
        return FrameLayout(this).apply {
            // Left D-PAD Cluster
            val dpad = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                addView(makeTouchButton("▲", BTN_UP, alpha, Triple(14, 116, 144)))
                addView(LinearLayout(context).apply {
                    orientation = LinearLayout.HORIZONTAL
                    addView(makeTouchButton("◀", BTN_LEFT, alpha, Triple(14, 116, 144)))
                    addView(makeTouchButton("▶", BTN_RIGHT, alpha, Triple(14, 116, 144)))
                })
                addView(makeTouchButton("▼", BTN_DOWN, alpha, Triple(14, 116, 144)))
            }
            addView(
                dpad,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.BOTTOM or Gravity.START
                ).apply { leftMargin = 28; bottomMargin = 32 }
            )

            // Right Face Buttons (△ □ ○ ×)
            val face = LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                addView(makeTouchButton("△", BTN_TRIANGLE, alpha, Triple(59, 130, 246)))
                addView(LinearLayout(context).apply {
                    orientation = LinearLayout.HORIZONTAL
                    addView(makeTouchButton("□", BTN_SQUARE, alpha, Triple(124, 58, 237)))
                    addView(makeTouchButton("○", BTN_CIRCLE, alpha, Triple(225, 29, 72)))
                })
                addView(makeTouchButton("×", BTN_CROSS, alpha, Triple(14, 165, 233)))
            }
            addView(
                face,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.BOTTOM or Gravity.END
                ).apply { rightMargin = 28; bottomMargin = 32 }
            )

            // Shoulders L / R
            addView(
                makeTouchButton("L", BTN_L, alpha, Triple(30, 58, 138)),
                FrameLayout.LayoutParams(140, 80, Gravity.TOP or Gravity.START).apply {
                    leftMargin = 28; topMargin = 20
                }
            )
            addView(
                makeTouchButton("R", BTN_R, alpha, Triple(30, 58, 138)),
                FrameLayout.LayoutParams(140, 80, Gravity.TOP or Gravity.END).apply {
                    rightMargin = 28; topMargin = 20
                }
            )

            // Bottom Center SELECT / START
            val center = LinearLayout(context).apply {
                orientation = LinearLayout.HORIZONTAL
                addView(makeTouchButton("SELECT", BTN_SELECT, alpha, Triple(30, 41, 59)))
                addView(makeTouchButton("START", BTN_START, alpha, Triple(30, 41, 59)))
            }
            addView(
                center,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                ).apply { bottomMargin = 18 }
            )
        }
    }

    private fun buildQuickHudOverlay(activeAbi: String): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.argb(238, 6, 16, 43))
            setPadding(36, 28, 36, 28)

            addView(TextView(context).apply {
                text = "$gameTitle · ABI: $activeAbi · \${config.renderingBackend}"
                setTextColor(Color.WHITE)
                textSize = 14f
            })
            addView(Button(context).apply {
                text = "Save State (Slot \${config.saveStateSlot + 1})"
                setOnClickListener {
                    val ok = PspNativeBridge.saveState(config.saveStateSlot)
                    updateStatusBadge(if (ok) "STATE DISIMPAN" else "SAVE STATE GAGAL", if (ok) "#6EE7B7" else "#FCA5A5")
                }
            })
            addView(Button(context).apply {
                text = "Load State (Slot \${config.saveStateSlot + 1})"
                setOnClickListener {
                    val ok = PspNativeBridge.loadState(config.saveStateSlot)
                    updateStatusBadge(if (ok) "STATE DIMUAT" else "LOAD STATE GAGAL", if (ok) "#6EE7B7" else "#FCA5A5")
                }
            })
            addView(Button(context).apply {
                text = "Pause / Resume"
                setOnClickListener {
                    if (emulationRunning.get()) {
                        emulationRunning.set(false)
                        PspNativeBridge.pauseEmulation()
                        updateStatusBadge("PAUSED · $gameFormat", "#FDE68A")
                    } else {
                        emulationRunning.set(true)
                        PspNativeBridge.resumeEmulation()
                        updateStatusBadge("RUNNING · $gameFormat", "#6EE7B7")
                    }
                }
            })
            addView(Button(context).apply {
                text = "Reset Emulator"
                setOnClickListener {
                    val ok = PspNativeBridge.resetEmulation()
                    updateStatusBadge(if (ok) "RESET OK · $gameFormat" else "RESET GAGAL", if (ok) "#6EE7B7" else "#FCA5A5")
                }
            })
            addView(Button(context).apply {
                text = "Tampilkan / Sembunyikan Kontrol Sentuh"
                setOnClickListener {
                    touchControlsVisible = !touchControlsVisible
                    touchLayer?.visibility = if (touchControlsVisible) View.VISIBLE else View.GONE
                }
            })
            addView(Button(context).apply {
                text = "Lanjutkan"
                setOnClickListener { hudOverlay?.visibility = View.GONE }
            })
            addView(Button(context).apply {
                text = "Keluar ke Hub"
                setOnClickListener { finish() }
            })
        }
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        val frame = holder.surfaceFrame
        startEmulationPipeline(holder, frame.width().coerceAtLeast(480), frame.height().coerceAtLeast(272))
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        if (PspNativeCore.ensureBridgeLoaded()) {
            PspNativeCore.attachSurface(holder.surface, width, height)
        }
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        emulationRunning.set(false)
        renderThread?.interrupt()
        renderThread = null
        if (PspNativeCore.ensureBridgeLoaded()) {
            PspNativeCore.detachSurface()
        }
    }

    private fun keyCodeToBit(keyCode: Int): Int = when (keyCode) {
        KeyEvent.KEYCODE_DPAD_UP -> BTN_UP
        KeyEvent.KEYCODE_DPAD_DOWN -> BTN_DOWN
        KeyEvent.KEYCODE_DPAD_LEFT -> BTN_LEFT
        KeyEvent.KEYCODE_DPAD_RIGHT -> BTN_RIGHT
        KeyEvent.KEYCODE_BUTTON_A -> BTN_CROSS
        KeyEvent.KEYCODE_BUTTON_B -> BTN_CIRCLE
        KeyEvent.KEYCODE_BUTTON_X -> BTN_SQUARE
        KeyEvent.KEYCODE_BUTTON_Y -> BTN_TRIANGLE
        KeyEvent.KEYCODE_BUTTON_L1 -> BTN_L
        KeyEvent.KEYCODE_BUTTON_R1 -> BTN_R
        KeyEvent.KEYCODE_BUTTON_START -> BTN_START
        KeyEvent.KEYCODE_BUTTON_SELECT -> BTN_SELECT
        else -> 0
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        val bit = keyCodeToBit(keyCode)
        if (bit != 0 && PspNativeCore.ensureBridgeLoaded()) {
            val next = buttonMask.updateAndGet { it or bit }
            PspNativeCore.setControllerInput(next, 0f, 0f, event?.deviceId ?: 10)
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent?): Boolean {
        val bit = keyCodeToBit(keyCode)
        if (bit != 0 && PspNativeCore.ensureBridgeLoaded()) {
            val next = buttonMask.updateAndGet { it and bit.inv() }
            PspNativeCore.setControllerInput(next, 0f, 0f, event?.deviceId ?: 10)
            return true
        }
        return super.onKeyUp(keyCode, event)
    }

    override fun onGenericMotionEvent(event: MotionEvent?): Boolean {
        if (event != null && PspNativeCore.ensureBridgeLoaded()) {
            val deadzone = config.deadzonePct / 100f
            val x = event.getAxisValue(MotionEvent.AXIS_X)
            val y = event.getAxisValue(MotionEvent.AXIS_Y)
            val fx = if (kotlin.math.abs(x) < deadzone) 0f else (x * config.analogSensitivity).coerceIn(-1f, 1f)
            val fy = if (kotlin.math.abs(y) < deadzone) 0f else (y * config.analogSensitivity).coerceIn(-1f, 1f)
            PspNativeCore.setControllerInput(buttonMask.get(), fx, fy, event.deviceId)
        }
        return super.onGenericMotionEvent(event)
    }

    override fun onPause() {
        super.onPause()
        if (config.autoSaveState) {
            PspNativeBridge.saveState(config.saveStateSlot)
        }
        PspNativeBridge.pauseEmulation()
    }

    override fun onResume() {
        super.onResume()
        applyImmersiveSystemBars()
        PspNativeBridge.resumeEmulation()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyImmersiveSystemBars()
        }
    }

    @Suppress("DEPRECATION")
    private fun applyImmersiveSystemBars() {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            runCatching {
                window.insetsController?.apply {
                    systemBarsBehavior =
                        android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    hide(
                        android.view.WindowInsets.Type.navigationBars() or
                            android.view.WindowInsets.Type.statusBars()
                    )
                }
            }
            WindowInsetsControllerCompat(window, window.decorView).apply {
                systemBarsBehavior =
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsetsCompat.Type.systemBars())
            }
        } else {
            window.decorView.systemUiVisibility =
                android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                    android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                    android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                    android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                    android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                    android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
        }
    }

    override fun onDestroy() {
        emulationRunning.set(false)
        renderThread?.interrupt()
        renderThread = null
        PspNativeBridge.stopEmulation()
        runCatching { gamePfd?.close() }
        gamePfd = null
        super.onDestroy()
    }
}
`,
  },
  {
    path: 'scripts/build_ppsspp_android.sh',
    module: 'scripts',
    language: 'bash',
    description:
      'Skrip build CI resmi untuk mengambil source PPSSPP ter-pin (hrydgard/ppsspp peeled commit + seluruh submodules), membangun ulang FFmpeg static PIC dari source untuk arm64-v8a & armeabi-v7a dengan NDK r27c (probe ld.lld -Wl,-z,text tanpa TEXTREL), mengompilasi libppsspp_jni.so dengan CMake 3.22.1, memverifikasi simbol JNI/ELF/DT_NEEDED, dan mengemas aset runtime GPL-2.0-or-later.',
    content: `#!/usr/bin/env bash
set -euo pipefail

# Build resmi PPSSPP native core (GPL-2.0-or-later) + FFmpeg PIC untuk NEXORA Android.
# Wajib dijalankan pada host Linux dengan Android NDK r27c + CMake 3.22.1 + git + make.
# TIDAK mengemas game komersial, ISO/CSO, atau file BIOS apa pun.
#
# Mode eksekusi (PPSSPP_BUILD_MODE):
#   full    (default) : prepare -> ffmpeg (ABI) -> ppsspp (ABI) -> verify & stage assets
#   prepare           : clone/update PPSSPP (peeled commit) & sync/init seluruh submodule
#   ffmpeg            : bangun/validasi FFmpeg static PIC untuk TARGET_ABI (arm64-v8a|armeabi-v7a|all)
#   ppsspp            : pasang FFmpeg PIC tervalidasi, build libppsspp_jni.so untuk TARGET_ABI
#   verify            : validasi ELF/TEXTREL/NEEDED/JNI, stage assets, tulis manifest JSON

PROJECT_DIR="\${1:?Usage: build_ppsspp_android.sh <PROJECT_DIR> [PPSSPP_REF] [TARGET_ABI]}"
PPSSPP_REF="\${2:-v1.18.1}"
TARGET_ABI="\${3:-all}"
PPSSPP_BUILD_MODE="\${PPSSPP_BUILD_MODE:-full}"
PPSSPP_REPO="https://github.com/hrydgard/ppsspp.git"
PPSSPP_EXPECTED_COMMIT="\${PPSSPP_EXPECTED_COMMIT:-}"
WORK_DIR="\${PPSSPP_WORK_DIR:-/tmp/nexora-ppsspp-src}"
BUILD_ROOT="\${PPSSPP_BUILD_ROOT:-/tmp/nexora-ppsspp-build}"
FFMPEG_CACHE_DIR="\${FFMPEG_CACHE_DIR:-/tmp/nexora-ppsspp-ffmpeg-cache}"
OUT_REPORT_DIR="\${PPSSPP_REPORT_DIR:-\${PROJECT_DIR}/build/ppsspp-reports}"
STATE_DIR="\${BUILD_ROOT}/state"
FORCE_REBUILD_FFMPEG="\${FORCE_REBUILD_FFMPEG:-0}"
REQUIRE_ARM64="\${REQUIRE_ARM64:-1}"
REQUIRE_ARMV7="\${REQUIRE_ARMV7:-0}"
ANDROID_API="\${ANDROID_API:-29}"

NDK_VERSION_EXPECTED="27.2.12479018"
NDK_HOME="\${ANDROID_NDK_HOME:-\${ANDROID_HOME:-}/ndk/\${NDK_VERSION_EXPECTED}}"
CMAKE_BIN="\${CMAKE_BIN:-\${ANDROID_HOME:-}/cmake/3.22.1/bin/cmake}"
NINJA_BIN="\${NINJA_BIN:-\${ANDROID_HOME:-}/cmake/3.22.1/bin/ninja}"
LLVM_TOOLCHAIN="\${NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64"
LLVM_BIN="\${LLVM_TOOLCHAIN}/bin"
NDK_SYSROOT="\${LLVM_TOOLCHAIN}/sysroot"

if [ ! -d "$NDK_HOME" ]; then
  echo "ERROR: Android NDK r27c tidak ditemukan di $NDK_HOME" >&2
  exit 1
fi
if [ ! -d "$LLVM_BIN" ] || [ ! -d "$NDK_SYSROOT" ]; then
  echo "ERROR: Toolchain LLVM / sysroot NDK tidak lengkap di $LLVM_TOOLCHAIN" >&2
  exit 1
fi
if [ ! -x "$CMAKE_BIN" ]; then
  CMAKE_BIN="$(command -v cmake || true)"
fi
if [ -z "$CMAKE_BIN" ]; then
  echo "ERROR: CMake 3.22.1 tidak ditemukan." >&2
  exit 1
fi
if [ ! -x "$NINJA_BIN" ]; then
  NINJA_BIN="$(command -v ninja || true)"
fi

READELF="\${LLVM_BIN}/llvm-readelf"
LLVM_NM="\${LLVM_BIN}/llvm-nm"
LLVM_AR="\${LLVM_BIN}/llvm-ar"
LLVM_RANLIB="\${LLVM_BIN}/llvm-ranlib"
LLVM_STRIP="\${LLVM_BIN}/llvm-strip"
MAKE_BIN="$(command -v make || true)"

for tool in "$READELF" "$LLVM_NM" "$LLVM_AR" "$LLVM_RANLIB" "$LLVM_STRIP"; do
  if [ ! -x "$tool" ]; then
    echo "ERROR: Tool NDK wajib tidak ditemukan: $tool" >&2
    exit 1
  fi
done

case "$TARGET_ABI" in
  all|arm64-v8a|armeabi-v7a) ;;
  *)
    echo "ERROR: TARGET_ABI tidak valid: $TARGET_ABI (gunakan all, arm64-v8a, atau armeabi-v7a)" >&2
    exit 1
    ;;
esac

case "$PPSSPP_BUILD_MODE" in
  full|prepare|ffmpeg|ppsspp|verify) ;;
  *)
    echo "ERROR: PPSSPP_BUILD_MODE tidak valid: $PPSSPP_BUILD_MODE" >&2
    exit 1
    ;;
esac

NDK_VERSION="$NDK_VERSION_EXPECTED"
if [ -f "$NDK_HOME/source.properties" ]; then
  DETECTED_NDK="$(grep -m1 '^Pkg.Revision' "$NDK_HOME/source.properties" | cut -d= -f2- | tr -d '[:space:]' || true)"
  if [ -n "$DETECTED_NDK" ]; then
    NDK_VERSION="$DETECTED_NDK"
  fi
fi

mkdir -p \\
  "$OUT_REPORT_DIR" \\
  "$BUILD_ROOT" \\
  "$FFMPEG_CACHE_DIR" \\
  "$STATE_DIR" \\
  "$PROJECT_DIR/app/src/main/jniLibs/arm64-v8a" \\
  "$PROJECT_DIR/app/src/main/jniLibs/armeabi-v7a" \\
  "$PROJECT_DIR/app/src/main/assets/ppsspp"

REQUIRED_FFMPEG_LIBS=(
  "libavcodec.a"
  "libavformat.a"
  "libavutil.a"
  "libswresample.a"
  "libswscale.a"
)

file_size_bytes() {
  stat -c%s "$1" 2>/dev/null || wc -c < "$1"
}

resolve_abi_triplet() {
  local ABI="$1"
  if [ "$ABI" = "arm64-v8a" ]; then
    echo "aarch64-linux-android"
  else
    echo "armv7a-linux-androideabi"
  fi
}

resolve_abi_clang_prefix() {
  local ABI="$1"
  if [ "$ABI" = "arm64-v8a" ]; then
    echo "aarch64-linux-android\${ANDROID_API}"
  else
    echo "armv7a-linux-androideabi\${ANDROID_API}"
  fi
}

# Tentukan nama subdirektori FFmpeg Android yang dibaca oleh CMakeLists.txt PPSSPP.
# PPSSPP v1.18.1 umumnya memakai ffmpeg/android/arm64 dan ffmpeg/android/armv7 (atau arm).
detect_ppsspp_ffmpeg_subdirs() {
  local ABI="$1"
  local FOUND=()
  local CANDIDATES=()
  if [ "$ABI" = "arm64-v8a" ]; then
    CANDIDATES=("arm64" "arm64-v8a" "aarch64")
  else
    CANDIDATES=("armv7" "armeabi-v7a" "arm")
  fi

  local CMAKE_FILE="$WORK_DIR/CMakeLists.txt"
  for cand in "\${CANDIDATES[@]}"; do
    if [ -d "$WORK_DIR/ffmpeg/android/$cand" ]; then
      FOUND+=("$cand")
    elif [ -f "$CMAKE_FILE" ] && grep -qE "ffmpeg/android/\${cand}(/|\\")" "$CMAKE_FILE"; then
      FOUND+=("$cand")
    fi
  done

  if [ "\${#FOUND[@]}" -eq 0 ]; then
    if [ "$ABI" = "arm64-v8a" ]; then
      FOUND=("arm64")
    else
      FOUND=("armv7")
    fi
  fi

  printf '%s\\n' "\${FOUND[@]}" | awk '!seen[$0]++'
}

resolve_ppsspp_source_metadata() {
  if [ ! -d "$WORK_DIR/.git" ]; then
    echo "ERROR: Source PPSSPP belum tersedia di $WORK_DIR (jalankan mode prepare terlebih dahulu)." >&2
    exit 1
  fi
  PPSSPP_COMMIT="$(git -C "$WORK_DIR" rev-parse --verify "HEAD^{commit}")"
  if [ -d "$WORK_DIR/ffmpeg/.git" ] || [ -f "$WORK_DIR/ffmpeg/.git" ]; then
    FFMPEG_COMMIT="$(git -C "$WORK_DIR/ffmpeg" rev-parse --verify "HEAD^{commit}")"
  else
    FFMPEG_COMMIT="unknown"
  fi
}

prepare_ppsspp_source() {
  echo "==> Preparing official PPSSPP source (ref=$PPSSPP_REF)..."
  if [ ! -d "$WORK_DIR/.git" ]; then
    rm -rf "$WORK_DIR"
    mkdir -p "$WORK_DIR"
    git -C "$WORK_DIR" init -q
    git -C "$WORK_DIR" remote add origin "$PPSSPP_REPO"
    if [[ "$PPSSPP_REF" =~ ^[0-9a-fA-F]{7,40}$ ]]; then
      git -C "$WORK_DIR" fetch --force --depth 1 origin "$PPSSPP_REF" || git -C "$WORK_DIR" fetch --force --tags origin
    else
      if ! git -C "$WORK_DIR" fetch --force --depth 1 origin "refs/tags/\${PPSSPP_REF}:refs/tags/\${PPSSPP_REF}"; then
        git -C "$WORK_DIR" fetch --force --depth 1 origin "$PPSSPP_REF" || git -C "$WORK_DIR" fetch --force --tags origin
      fi
    fi
  else
    echo "==> Refreshing cached PPSSPP source to ref=$PPSSPP_REF..."
    git -C "$WORK_DIR" remote set-url origin "$PPSSPP_REPO"
    if [[ "$PPSSPP_REF" =~ ^[0-9a-fA-F]{7,40}$ ]]; then
      git -C "$WORK_DIR" fetch --force origin "$PPSSPP_REF" || git -C "$WORK_DIR" fetch --force --tags origin
    else
      # Fetch tag/branch secara eksplisit lalu kupas annotated tag ke commit object (menghindari warning 'is not a commit!')
      if ! git -C "$WORK_DIR" fetch --force --depth 1 origin "refs/tags/\${PPSSPP_REF}:refs/tags/\${PPSSPP_REF}"; then
        git -C "$WORK_DIR" fetch --force --tags origin
      fi
    fi
  fi

  # Pastikan ref/tag dikupas ke SHA commit sejati (annotated tag -> commit^{commit})
  local RESOLVED_COMMIT=""
  if RESOLVED_COMMIT="$(git -C "$WORK_DIR" rev-parse --verify "refs/tags/\${PPSSPP_REF}^{commit}" 2>/dev/null)"; then
    :
  elif RESOLVED_COMMIT="$(git -C "$WORK_DIR" rev-parse --verify "\${PPSSPP_REF}^{commit}" 2>/dev/null)"; then
    :
  else
    echo "INFO: Ref $PPSSPP_REF belum ter-resolve pada shallow clone, mengambil riwayat tags lengkap..."
    git -C "$WORK_DIR" fetch --force --tags origin
    RESOLVED_COMMIT="$(git -C "$WORK_DIR" rev-parse --verify "\${PPSSPP_REF}^{commit}")"
  fi

  local OBJ_TYPE
  OBJ_TYPE="$(git -C "$WORK_DIR" cat-file -t "$RESOLVED_COMMIT")"
  if [ "$OBJ_TYPE" != "commit" ]; then
    echo "ERROR: Resolved ref $PPSSPP_REF ($RESOLVED_COMMIT) bertipe '$OBJ_TYPE', bukan commit!" >&2
    exit 1
  fi

  if [ -n "$PPSSPP_EXPECTED_COMMIT" ] && [ "$RESOLVED_COMMIT" != "$PPSSPP_EXPECTED_COMMIT" ]; then
    echo "ERROR: Commit PPSSPP mismatch! Expected $PPSSPP_EXPECTED_COMMIT, got $RESOLVED_COMMIT" >&2
    exit 1
  fi

  git -c advice.detachedHead=false -C "$WORK_DIR" checkout --detach --force "$RESOLVED_COMMIT"

  # Bersihkan sisa build out-of-date di dalam source tree (jika ada dari cache v1 lama)
  rm -rf "$WORK_DIR"/build-nexora-* "$WORK_DIR"/ffmpeg-build-*

  echo "==> Initializing all PPSSPP git submodules (reproducible pinned revisions)..."
  git -C "$WORK_DIR" submodule sync --recursive
  if ! git -C "$WORK_DIR" submodule update --init --recursive --depth 1; then
    echo "WARN: Shallow submodule update gagal (non-tip commit), mengulang penuh..."
    git -C "$WORK_DIR" submodule update --init --recursive
  fi

  # Pastikan submodule kritis tersedia sebelum FFmpeg/CMake berjalan
  for req_dir in "ext/glslang" "ext/SPIRV-Cross" "ext/armips" "ffmpeg"; do
    if [ ! -d "$WORK_DIR/$req_dir" ] || [ -z "$(ls -A "$WORK_DIR/$req_dir" 2>/dev/null || true)" ]; then
      echo "ERROR: Submodule wajib PPSSPP kosong atau hilang: $req_dir" >&2
      exit 1
    fi
  done

  if [ ! -x "$WORK_DIR/ffmpeg/configure" ]; then
    echo "ERROR: $WORK_DIR/ffmpeg/configure tidak ditemukan atau tidak executable!" >&2
    exit 1
  fi

  # Catat status prebuilt FFmpeg bawaan submodule untuk laporan audit
  resolve_ppsspp_source_metadata
  echo "PPSSPP pinned ref=$PPSSPP_REF resolvedCommit=$PPSSPP_COMMIT ffmpegCommit=$FFMPEG_COMMIT"
  echo "PPSSPP_COMMIT=$PPSSPP_COMMIT" > "$STATE_DIR/source-meta.env"
  echo "FFMPEG_COMMIT=$FFMPEG_COMMIT" >> "$STATE_DIR/source-meta.env"
  echo "PPSSPP_REF=$PPSSPP_REF" >> "$STATE_DIR/source-meta.env"

  {
    echo "PPSSPP_REF=$PPSSPP_REF"
    echo "PPSSPP_COMMIT=$PPSSPP_COMMIT"
    echo "FFMPEG_COMMIT=$FFMPEG_COMMIT"
    echo "Submodule ffmpeg status:"
    git -C "$WORK_DIR" submodule status ffmpeg || true
    echo "Detected prebuilt FFmpeg dirs:"
    find "$WORK_DIR/ffmpeg/android" -maxdepth 3 -name "libavcodec.a" -exec ls -lh {} + 2>/dev/null || echo "(none)"
  } | tee "$OUT_REPORT_DIR/ppsspp-source-audit.txt"
}

# Ekstrak flag komponen (--enable-decoder/demuxer/parser/bsf/protocol/muxer/encoder) dari skrip resmi
# PPSSPP di submodule ffmpeg agar set codec multimedia PSP (ATRAC3/3+, H.264, AAC, MP3, PSMF, dll.)
# tetap 100% sinkron dengan versi PPSSPP yang di-checkout.
collect_ppsspp_ffmpeg_component_flags() {
  local FFMPEG_SRC="$WORK_DIR/ffmpeg"
  local REF_SCRIPT=""
  for cand in \\
    "$FFMPEG_SRC/android_arm64-v8a.sh" \\
    "$FFMPEG_SRC/android_armv7.sh" \\
    "$FFMPEG_SRC/android_arm.sh" \\
    "$FFMPEG_SRC/android.sh" \\
    "$FFMPEG_SRC/linux_x86-64.sh"; do
    if [ -f "$cand" ]; then
      REF_SCRIPT="$cand"
      break
    fi
  done

  local EXTRACTED=""
  if [ -n "$REF_SCRIPT" ]; then
    EXTRACTED="$(python3 - "$REF_SCRIPT" <<'PY'
import re, sys
text = open(sys.argv[1], "r", encoding="utf-8", errors="replace").read()
# Gabungkan line continuation
text = re.sub(r"\\\\\\r?\\n", " ", text)
flags = []
seen = set()
# Ambil hanya flag komponen multimedia/codec (JANGAN ambil toolchain, arch, prefix, atau flag non-PIC)
allowed_re = re.compile(
    r"^--(?:enable|disable)-(?:"
    r"decoder|encoder|demuxer|muxer|parser|bsf|protocol|indev|outdev|hwaccel|filter|"
    r"everything|decoders|encoders|demuxers|muxers|parsers|bsfs|protocols|indevs|outdevs|hwaccels|filters|"
    r"avcodec|avformat|avutil|swresample|swscale|avdevice|avfilter|postproc|"
    r"network|pthreads|zlib|small|runtime-cpudetect|safe-bitstream-reader|"
    r"gpl|nonfree|version3|error-resilience"
    r")(?:=.*)?$"
)
for tok in re.findall(r"--[a-zA-Z0-9_.,=+-]+", text):
    # Normalkan nilai yang memakai koma atau nama codec
    if allowed_re.match(tok) and tok not in seen:
        seen.add(tok)
        flags.append(tok)
print("\\n".join(flags))
PY
)"
  fi

  if [ -n "$EXTRACTED" ] && printf '%s\\n' "$EXTRACTED" | grep -qE "enable-decoder=.*(h264|atrac|aac)|enable-avcodec"; then
    printf '%s\\n' "$EXTRACTED"
    return 0
  fi

  # Fallback komprehensif khusus PSP PPSSPP (jika skrip referensi submodule tidak mengandung flag codec standar)
  cat <<'FLAGS'
--disable-everything
--enable-avcodec
--enable-avformat
--enable-avutil
--enable-swresample
--enable-swscale
--disable-avdevice
--disable-avfilter
--disable-postproc
--disable-network
--enable-pthreads
--enable-decoder=h264
--enable-decoder=atrac3
--enable-decoder=atrac3p
--enable-decoder=atrac3al
--enable-decoder=atrac3pal
--enable-decoder=aac
--enable-decoder=aac_latm
--enable-decoder=mp3
--enable-decoder=mp3float
--enable-decoder=mp3adu
--enable-decoder=mp3adufloat
--enable-decoder=mp3on4
--enable-decoder=mp3on4float
--enable-decoder=mpeg1video
--enable-decoder=mpeg2video
--enable-decoder=mpeg4
--enable-decoder=mjpeg
--enable-decoder=mjpegb
--enable-decoder=pcm_s16le
--enable-decoder=pcm_s16be
--enable-decoder=pcm_s16le_planar
--enable-decoder=pcm_u8
--enable-decoder=pcm_f32le
--enable-decoder=adpcm_psx
--enable-decoder=rawvideo
--enable-parser=h264
--enable-parser=aac
--enable-parser=aac_latm
--enable-parser=mpegaudio
--enable-parser=mpegvideo
--enable-parser=mpeg4video
--enable-parser=mjpeg
--enable-demuxer=mpegps
--enable-demuxer=mpegvideo
--enable-demuxer=h264
--enable-demuxer=aac
--enable-demuxer=mp3
--enable-demuxer=wav
--enable-demuxer=oma
--enable-demuxer=mov
--enable-demuxer=mjpeg
--enable-demuxer=rawvideo
--enable-demuxer=image2
--enable-demuxer=avi
--enable-demuxer=matroska
--enable-bsf=h264_mp4toannexb
--enable-bsf=aac_adtstoasc
--enable-bsf=mjpeg2jpeg
--enable-protocol=file
--enable-protocol=pipe
--enable-protocol=data
FLAGS
}

# Verifikasi arsitektur ELF seluruh object di dalam 5 static archive FFmpeg (tanpa kontaminasi lintas-ABI).
verify_ffmpeg_archives_elf() {
  local ABI="$1"
  local LIB_DIR="$2"
  local EXPECTED_CLASS="ELF64"
  local EXPECTED_MACHINE="AArch64"
  if [ "$ABI" = "armeabi-v7a" ]; then
    EXPECTED_CLASS="ELF32"
    EXPECTED_MACHINE="ARM"
  fi

  for lib_name in "\${REQUIRED_FFMPEG_LIBS[@]}"; do
    local LIB_PATH="\${LIB_DIR}/\${lib_name}"
    if [ ! -s "$LIB_PATH" ]; then
      echo "ERROR: Archive FFmpeg hilang atau kosong: $LIB_PATH" >&2
      return 1
    fi
    local TMP_HDR
    TMP_HDR="$("$READELF" -h "$LIB_PATH" 2>&1 || true)"
    local OBJ_COUNT
    OBJ_COUNT="$(printf '%s\\n' "$TMP_HDR" | grep -c "^File:" || true)"
    if [ "$OBJ_COUNT" -lt 1 ]; then
      echo "ERROR: Archive FFmpeg tidak berisi object ELF valid: $LIB_PATH" >&2
      return 1
    fi
    local CLASS_COUNT
    CLASS_COUNT="$(printf '%s\\n' "$TMP_HDR" | grep -c "Class:[[:space:]]*\${EXPECTED_CLASS}$" || true)"
    local MACH_COUNT
    MACH_COUNT="$(printf '%s\\n' "$TMP_HDR" | grep -c "Machine:[[:space:]]*\${EXPECTED_MACHINE}$" || true)"
    if [ "$CLASS_COUNT" -ne "$OBJ_COUNT" ] || [ "$MACH_COUNT" -ne "$OBJ_COUNT" ]; then
      echo "ERROR: Kontaminasi ABI terdeteksi di $LIB_PATH (diharapkan $OBJ_COUNT x $EXPECTED_CLASS/$EXPECTED_MACHINE, ditemukan class=$CLASS_COUNT machine=$MACH_COUNT)!" >&2
      return 1
    fi
    echo "ELF ARCHIVE OK: $lib_name ($OBJ_COUNT objects -> $EXPECTED_CLASS $EXPECTED_MACHINE)"
  done
  return 0
}

# Probe linker ld.lld NYATA (-shared -Wl,-z,text --whole-archive) untuk memastikan seluruh object C & ASM
# di dalam static archive FFmpeg bebas dari relokasi non-PIC (R_AARCH64_ADR_PREL_PG_HI21 / TEXTREL).
probe_ffmpeg_pic_with_lld() {
  local ABI="$1"
  local LIB_DIR="$2"
  local PROBE_LOG="$3"
  local CC_BIN="\${LLVM_BIN}/$(resolve_abi_clang_prefix "$ABI")-clang"
  local PROBE_SO="\${BUILD_ROOT}/pic-probe-\${ABI}.so"
  rm -f "$PROBE_SO"

  local MAX_PAGE="4096"
  if [ "$ABI" = "arm64-v8a" ]; then
    MAX_PAGE="16384"
  fi

  local ARCHIVE_ARGS=()
  for lib_name in "\${REQUIRED_FFMPEG_LIBS[@]}"; do
    ARCHIVE_ARGS+=("\${LIB_DIR}/\${lib_name}")
  done

  echo "==> Running ld.lld -shared -Wl,-z,text PIC probe on FFmpeg archives ($ABI)..."
  set +e
  "$CC_BIN" \\
    --sysroot="$NDK_SYSROOT" \\
    -shared \\
    -fPIC \\
    -fuse-ld=lld \\
    -Wl,-z,text \\
    -Wl,-z,noexecstack \\
    -Wl,-z,max-page-size="$MAX_PAGE" \\
    -Wl,--unresolved-symbols=ignore-all \\
    -Wl,--whole-archive \\
    "\${ARCHIVE_ARGS[@]}" \\
    -Wl,--no-whole-archive \\
    -lm -latomic \\
    -o "$PROBE_SO" >"$PROBE_LOG" 2>&1
  local LINK_RC=$?
  set -e

  if [ "$LINK_RC" -ne 0 ] || [ ! -s "$PROBE_SO" ]; then
    echo "FAIL: ld.lld PIC probe gagal untuk FFmpeg ($ABI, exit=$LINK_RC):" >&2
    cat "$PROBE_LOG" >&2
    rm -f "$PROBE_SO"
    return 1
  fi

  if grep -iE "R_AARCH64_CONDBR19|R_AARCH64_ADR_PREL_PG_HI21|out of range|relocation truncated|recompile with -fPIC|can't create dynamic relocation|text relocation" "$PROBE_LOG"; then
    echo "FAIL: Ditemukan error/warning relokasi non-PIC atau far-branch pada probe FFmpeg ($ABI)!" >&2
    rm -f "$PROBE_SO"
    return 1
  fi

  # Audit relokasi R_AARCH64_CONDBR19 lintas-simbol pada static archives ARM64
  # (mencegah bug FFmpeg 3.0 seperti swri_oldapi_conv_fltp_to_s16_nch_neon di libswresample.a saat di-link ke binary besar)
  if [ "$ABI" = "arm64-v8a" ]; then
    for lib_name in "\${REQUIRED_FFMPEG_LIBS[@]}"; do
      local LIB_PATH="\${LIB_DIR}/\${lib_name}"
      local BAD_CONDBR
      BAD_CONDBR="$("$READELF" -r "$LIB_PATH" 2>/dev/null | awk '
        /R_AARCH64_CONDBR19/ {
          sym=$5
          if (sym != "" && sym !~ /^\./) print $0
        }' || true)"
      if [ -n "$BAD_CONDBR" ]; then
        echo "FAIL: Relokasi R_AARCH64_CONDBR19 ke simbol non-lokal terdeteksi di $lib_name (rawan out-of-range saat di-link ke libppsspp_jni.so):" | tee -a "$PROBE_LOG" >&2
        printf '%s\n' "$BAD_CONDBR" | head -n 20 | tee -a "$PROBE_LOG" >&2
        rm -f "$PROBE_SO"
        return 1
      fi
    done
  fi

  local DYN_DUMP
  DYN_DUMP="$("$READELF" -d "$PROBE_SO")"
  if printf '%s\\n' "$DYN_DUMP" | grep -qE "TEXTREL"; then
    echo "FAIL: Ditemukan DT_TEXTREL/DF_TEXTREL pada hasil probe FFmpeg ($ABI)!" >&2
    rm -f "$PROBE_SO"
    return 1
  fi

  rm -f "$PROBE_SO"
  echo "PASS: FFmpeg PIC ld.lld probe bersih tanpa TEXTREL ($ABI)." | tee -a "$PROBE_LOG"
  return 0
}

ffmpeg_cache_is_valid() {
  local ABI="$1"
  local PREFIX="\${FFMPEG_CACHE_DIR}/\${ABI}"
  local STAMP="\${PREFIX}/.nexora-ffmpeg-pic-stamp"
  if [ "$FORCE_REBUILD_FFMPEG" = "1" ]; then
    return 1
  fi
  if [ ! -f "$STAMP" ] || [ ! -f "\${PREFIX}/.sha256sums" ]; then
    return 1
  fi
  grep -qx "ABI=\${ABI}" "$STAMP" || return 1
  grep -qx "PIC=1" "$STAMP" || return 1
  grep -qx "NDK_VERSION=\${NDK_VERSION}" "$STAMP" || return 1
  grep -qx "ANDROID_API=\${ANDROID_API}" "$STAMP" || return 1
  grep -qx "PPSSPP_COMMIT=\${PPSSPP_COMMIT}" "$STAMP" || return 1
  grep -qx "FFMPEG_COMMIT=\${FFMPEG_COMMIT}" "$STAMP" || return 1
  (cd "\${PREFIX}/lib" && sha256sum -c "\${PREFIX}/.sha256sums" >/dev/null 2>&1) || return 1
  verify_ffmpeg_archives_elf "$ABI" "\${PREFIX}/lib" >/dev/null 2>&1 || return 1
  probe_ffmpeg_pic_with_lld "$ABI" "\${PREFIX}/lib" "\${OUT_REPORT_DIR}/ffmpeg-pic-probe-\${ABI}.log" >/dev/null 2>&1 || return 1
  return 0
}

build_ffmpeg_once() {
  local ABI="$1"
  local ASM_MODE="$2" # "asm" atau "no-asm"
  local PREFIX="\${FFMPEG_CACHE_DIR}/\${ABI}"
  local FFMPEG_BUILD_DIR="\${BUILD_ROOT}/ffmpeg-build-\${ABI}"
  local FFMPEG_SRC="$WORK_DIR/ffmpeg"
  local CFG_LOG="\${OUT_REPORT_DIR}/ffmpeg-configure-\${ABI}-\${ASM_MODE}.log"
  local BUILD_LOG="\${OUT_REPORT_DIR}/ffmpeg-build-\${ABI}-\${ASM_MODE}.log"

  rm -rf "$FFMPEG_BUILD_DIR" "$PREFIX"
  mkdir -p "$FFMPEG_BUILD_DIR" "$PREFIX"

  local CC_BIN="\${LLVM_BIN}/$(resolve_abi_clang_prefix "$ABI")-clang"
  local CXX_BIN="\${LLVM_BIN}/$(resolve_abi_clang_prefix "$ABI")-clang++"
  if [ ! -x "$CC_BIN" ]; then
    echo "ERROR: Compiler NDK tidak ditemukan: $CC_BIN" >&2
    return 1
  fi

  local CFG_HELP=""
  CFG_HELP="$("$FFMPEG_SRC/configure" --help 2>/dev/null || true)"

  local ARCH_FLAGS=()
  local EXTRA_CFLAGS=""
  local EXTRA_LDFLAGS=""

  if [ "$ABI" = "arm64-v8a" ]; then
    ARCH_FLAGS=(--arch=aarch64 --cpu=armv8-a)
    EXTRA_CFLAGS="-O2 -fPIC -DPIC -DANDROID -D__ANDROID_API__=\${ANDROID_API} -fno-strict-aliasing -fstack-protector-strong"
    EXTRA_LDFLAGS="-Wl,-z,noexecstack -Wl,-z,max-page-size=16384"
  else
    ARCH_FLAGS=(--arch=arm --cpu=armv7-a)
    if printf '%s\\n' "$CFG_HELP" | grep -qE -- "(^|[[:space:]])--(enable|disable)-neon\\b"; then
      ARCH_FLAGS+=(--enable-neon)
    fi
    if printf '%s\\n' "$CFG_HELP" | grep -qE -- "(^|[[:space:]])--(enable|disable)-thumb\\b"; then
      ARCH_FLAGS+=(--disable-thumb)
    fi
    EXTRA_CFLAGS="-O2 -fPIC -DPIC -march=armv7-a -mfloat-abi=softfp -mfpu=neon -marm -DANDROID -D__ANDROID_API__=\${ANDROID_API} -D_FILE_OFFSET_BITS=64 -fno-strict-aliasing -fstack-protector-strong"
    EXTRA_LDFLAGS="-Wl,-z,noexecstack -Wl,-z,max-page-size=4096"
  fi

  local OPTIONAL_TOOL_FLAGS=()
  if printf '%s\\n' "$CFG_HELP" | grep -qE -- "(^|[[:space:]])--cxx="; then
    OPTIONAL_TOOL_FLAGS+=("--cxx=$CXX_BIN")
  fi
  if printf '%s\\n' "$CFG_HELP" | grep -qE -- "(^|[[:space:]])--as="; then
    OPTIONAL_TOOL_FLAGS+=("--as=$CC_BIN")
  fi
  if printf '%s\\n' "$CFG_HELP" | grep -qE -- "(^|[[:space:]])--ranlib="; then
    OPTIONAL_TOOL_FLAGS+=("--ranlib=$LLVM_RANLIB")
  fi

  local OPTIONAL_DISABLE_FLAGS=()
  for opt_flag in \\
    --disable-htmlpages \\
    --disable-manpages \\
    --disable-podpages \\
    --disable-txtpages \\
    --disable-symver \\
    --disable-avdevice \\
    --disable-avfilter \\
    --disable-postproc \\
    --disable-vulkan \\
    --disable-cuda-llvm \\
    --disable-libxcb \\
    --disable-xlib \\
    --disable-sdl2 \\
    --disable-vaapi \\
    --disable-vdpau \\
    --disable-iconv \\
    --disable-bzlib \\
    --disable-lzma; do
    if printf '%s\\n' "$CFG_HELP" | grep -qF -- "$opt_flag"; then
      OPTIONAL_DISABLE_FLAGS+=("$opt_flag")
    fi
  done

  local ASM_FLAGS=()
  if [ "$ASM_MODE" = "no-asm" ]; then
    ASM_FLAGS=(--disable-asm)
    if printf '%s\\n' "$CFG_HELP" | grep -qF -- "--disable-inline-asm"; then
      ASM_FLAGS+=(--disable-inline-asm)
    fi
  fi

  local COMPONENT_FLAGS=()
  while IFS= read -r line; do
    [ -n "$line" ] && COMPONENT_FLAGS+=("$line")
  done < <(collect_ppsspp_ffmpeg_component_flags)

  # Catatan kompatibilitas FFmpeg 3.0 (ppsspp-ffmpeg commit 82049cca):
  # --extra-asflags TIDAK dikenali oleh configure versi ini.
  # PIC pada object C dan assembly diaktifkan melalui --enable-pic + -fPIC -DPIC di --extra-cflags
  # dan penggunaan compiler NDK Clang sebagai assembler (--as=$CC_BIN jika didukung).
  local CONFIGURE_ARGS=(
    --prefix="$PREFIX"
    --enable-cross-compile
    --target-os=android
    --sysroot="$NDK_SYSROOT"
    --cc="$CC_BIN"
    --ld="$CC_BIN"
    --ar="$LLVM_AR"
    --nm="$LLVM_NM"
    --strip="$LLVM_STRIP"
    "\${OPTIONAL_TOOL_FLAGS[@]}"
    --enable-pic
    --enable-static
    --disable-shared
    --disable-programs
    --disable-doc
    --disable-debug
    "\${OPTIONAL_DISABLE_FLAGS[@]}"
    "\${ARCH_FLAGS[@]}"
    "\${ASM_FLAGS[@]}"
    "\${COMPONENT_FLAGS[@]}"
    --extra-cflags="$EXTRA_CFLAGS"
    --extra-ldflags="$EXTRA_LDFLAGS"
    --extra-libs="-latomic -lm"
  )

  echo "==> Configuring FFmpeg PIC ($ABI, mode=$ASM_MODE, NDK=$NDK_VERSION, API=$ANDROID_API)..."
  {
    echo "CONFIGURE_CMD: $FFMPEG_SRC/configure \${CONFIGURE_ARGS[*]}"
    (cd "$FFMPEG_BUILD_DIR" && "$FFMPEG_SRC/configure" "\${CONFIGURE_ARGS[@]}")
  } >"$CFG_LOG" 2>&1 || {
    echo "ERROR: FFmpeg configure gagal ($ABI, mode=$ASM_MODE). Tail log:" >&2
    tail -n 60 "$CFG_LOG" >&2
    if [ -f "$FFMPEG_BUILD_DIR/ffbuild/config.log" ]; then
      echo "--- ffbuild/config.log (tail) ---" >&2
      tail -n 40 "$FFMPEG_BUILD_DIR/ffbuild/config.log" >&2
    elif [ -f "$FFMPEG_BUILD_DIR/config.log" ]; then
      echo "--- config.log (tail) ---" >&2
      tail -n 40 "$FFMPEG_BUILD_DIR/config.log" >&2
    fi
    return 1
  }

  # Pastikan config.mak benar-benar mengaktifkan CONFIG_PIC=yes dan SHARED=tidak
  if [ -f "$FFMPEG_BUILD_DIR/ffbuild/config.mak" ]; then
    grep -q "^CONFIG_PIC=yes" "$FFMPEG_BUILD_DIR/ffbuild/config.mak" || {
      echo "ERROR: CONFIG_PIC=yes tidak aktif di ffbuild/config.mak ($ABI)!" >&2
      return 1
    }
    echo "PASS: CONFIG_PIC=yes terkonfirmasi di ffbuild/config.mak ($ABI, mode=$ASM_MODE)."
  elif [ -f "$FFMPEG_BUILD_DIR/config.mak" ]; then
    grep -q "^CONFIG_PIC=yes" "$FFMPEG_BUILD_DIR/config.mak" || {
      echo "ERROR: CONFIG_PIC=yes tidak aktif di config.mak ($ABI)!" >&2
      return 1
    }
    echo "PASS: CONFIG_PIC=yes terkonfirmasi di config.mak ($ABI, mode=$ASM_MODE)."
  fi

  echo "==> Building & installing FFmpeg PIC ($ABI, mode=$ASM_MODE)..."
  "$MAKE_BIN" -C "$FFMPEG_BUILD_DIR" -j"$(nproc)" >"$BUILD_LOG" 2>&1 || {
    echo "ERROR: FFmpeg make gagal ($ABI, mode=$ASM_MODE). Tail log:" >&2
    tail -n 80 "$BUILD_LOG" >&2
    return 1
  }
  "$MAKE_BIN" -C "$FFMPEG_BUILD_DIR" install >>"$BUILD_LOG" 2>&1 || {
    echo "ERROR: FFmpeg make install gagal ($ABI, mode=$ASM_MODE). Tail log:" >&2
    tail -n 40 "$BUILD_LOG" >&2
    return 1
  }

  verify_ffmpeg_archives_elf "$ABI" "\${PREFIX}/lib"
  probe_ffmpeg_pic_with_lld "$ABI" "\${PREFIX}/lib" "\${OUT_REPORT_DIR}/ffmpeg-pic-probe-\${ABI}.log"
  return 0
}

build_ffmpeg_pic_for_abi() {
  local ABI="$1"
  local PREFIX="\${FFMPEG_CACHE_DIR}/\${ABI}"
  local STAMP="\${PREFIX}/.nexora-ffmpeg-pic-stamp"

  if [ -z "$MAKE_BIN" ]; then
    echo "ERROR: GNU make tidak ditemukan (wajib untuk membangun FFmpeg dari source)." >&2
    exit 1
  fi

  if ffmpeg_cache_is_valid "$ABI"; then
    echo "CACHE HIT (validated PIC): Menggunakan ulang FFmpeg PIC untuk $ABI dari $PREFIX"
    cp "$STAMP" "\${OUT_REPORT_DIR}/ffmpeg-stamp-\${ABI}.txt"
    return 0
  fi

  echo "==> Cache miss atau invalid — membangun ulang FFmpeg PIC untuk $ABI dari source..."
  local ASM_MODE_USED=""
  if build_ffmpeg_once "$ABI" "asm"; then
    ASM_MODE_USED="asm"
  else
    echo "WARN: FFmpeg PIC ($ABI) dengan hand-written asm gagal pada toolchain/relokasi (PIC/CONDBR19) NDK r27c."
    echo "WARN: Membangun ulang FFmpeg PIC ($ABI) dengan --enable-pic --disable-asm (seluruh codec multimedia tetap aktif, TANPA -Wl,-z,notext)."
    if build_ffmpeg_once "$ABI" "no-asm"; then
      ASM_MODE_USED="no-asm"
    else
      echo "ERROR: Build FFmpeg PIC gagal untuk ABI $ABI baik dengan asm maupun no-asm!" >&2
      return 1
    fi
  fi

  (cd "\${PREFIX}/lib" && sha256sum "\${REQUIRED_FFMPEG_LIBS[@]}" > "\${PREFIX}/.sha256sums")
  cat > "$STAMP" <<STAMP
ABI=\${ABI}
PIC=1
ASM_MODE=\${ASM_MODE_USED}
NDK_VERSION=\${NDK_VERSION}
ANDROID_API=\${ANDROID_API}
PPSSPP_COMMIT=\${PPSSPP_COMMIT}
FFMPEG_COMMIT=\${FFMPEG_COMMIT}
BUILT_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
STAMP
  cp "$STAMP" "\${OUT_REPORT_DIR}/ffmpeg-stamp-\${ABI}.txt"
  echo "PASS: FFmpeg PIC ($ABI, asm=\${ASM_MODE_USED}) tervalidasi & distamp."
  return 0
}

install_ffmpeg_into_ppsspp_tree() {
  local ABI="$1"
  local PREFIX="\${FFMPEG_CACHE_DIR}/\${ABI}"
  if [ ! -f "\${PREFIX}/.nexora-ffmpeg-pic-stamp" ]; then
    echo "ERROR: FFmpeg PIC untuk $ABI belum dibangun/tervalidasi di $PREFIX!" >&2
    exit 1
  fi
  verify_ffmpeg_archives_elf "$ABI" "\${PREFIX}/lib" >&2

  local SUBDIRS=()
  while IFS= read -r s; do
    [ -n "$s" ] && SUBDIRS+=("$s")
  done < <(detect_ppsspp_ffmpeg_subdirs "$ABI")

  for sub in "\${SUBDIRS[@]}"; do
    local DEST="$WORK_DIR/ffmpeg/android/$sub"
    echo "==> Replacing prebuilt FFmpeg at $DEST with newly built PIC FFmpeg ($ABI)..." >&2
    rm -rf "$DEST/lib" "$DEST/include"
    mkdir -p "$DEST/lib" "$DEST/include"
    cp -a "\${PREFIX}/lib/." "$DEST/lib/"
    cp -a "\${PREFIX}/include/." "$DEST/include/"
    cp "\${PREFIX}/.nexora-ffmpeg-pic-stamp" "$DEST/.nexora-ffmpeg-pic-stamp"
    # Pastikan checksum persis sama dengan hasil build PIC baru
    (cd "$DEST/lib" && sha256sum -c "\${PREFIX}/.sha256sums" >/dev/null)
  done
  printf '%s\\n' "\${SUBDIRS[0]}"
}

build_ppsspp_for_abi() {
  local ABI="$1"
  local PRIMARY_FFMPEG_SUBDIR
  PRIMARY_FFMPEG_SUBDIR="$(install_ffmpeg_into_ppsspp_tree "$ABI")"
  local FFMPEG_TARGET_DIR="$WORK_DIR/ffmpeg/android/$PRIMARY_FFMPEG_SUBDIR"

  # Selalu hapus build dir lama agar CMakeCache.txt tidak pernah mengacu ke prebuilt non-PIC lama
  local BUILD_DIR="\${BUILD_ROOT}/ppsspp-\${ABI}"
  rm -rf "$BUILD_DIR"

  local LD_ALIGN_FLAG="-Wl,-z,max-page-size=4096"
  if [ "$ABI" = "arm64-v8a" ]; then
    LD_ALIGN_FLAG="-Wl,-z,max-page-size=16384"
  fi
  local LINK_FLAGS="\${LD_ALIGN_FLAG} -Wl,-z,text -Wl,-z,noexecstack"

  echo "==> Configuring PPSSPP for ABI=$ABI (minSdk $ANDROID_API, Vulkan + OpenGL ES 3.0, FFmpeg PIC=$FFMPEG_TARGET_DIR)..."
  local GENERATOR_ARGS=()
  if [ -n "$NINJA_BIN" ]; then
    GENERATOR_ARGS=(-G "Ninja" "-DCMAKE_MAKE_PROGRAM=$NINJA_BIN")
  fi

  local CFG_LOG="\${OUT_REPORT_DIR}/ppsspp-cmake-configure-\${ABI}.log"
  local BLD_LOG="\${OUT_REPORT_DIR}/ppsspp-cmake-build-\${ABI}.log"

  "$CMAKE_BIN" -S "$WORK_DIR" -B "$BUILD_DIR" \\
    "\${GENERATOR_ARGS[@]}" \\
    -DCMAKE_TOOLCHAIN_FILE="$NDK_HOME/build/cmake/android.toolchain.cmake" \\
    -DANDROID=ON \\
    -DANDROID_ABI="$ABI" \\
    -DANDROID_PLATFORM="android-\${ANDROID_API}" \\
    -DANDROID_STL=c++_static \\
    -DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON \\
    -DCMAKE_POSITION_INDEPENDENT_CODE=ON \\
    -DCMAKE_BUILD_TYPE=Release \\
    -DCMAKE_SHARED_LINKER_FLAGS_INIT="$LINK_FLAGS" \\
    -DCMAKE_SHARED_LINKER_FLAGS="$LINK_FLAGS" \\
    -DUSE_FFMPEG=ON \\
    -DUSE_SYSTEM_FFMPEG=OFF \\
    -DUSING_QT_UI=OFF \\
    -DUSING_FBDEV=OFF \\
    -DUSING_X11_VULKAN=OFF \\
    -DUSE_DISCORD=OFF \\
    -DUSE_MINIUPNP=OFF \\
    -DUSING_WIN_UI=OFF \\
    -DUSING_EGL=ON \\
    -DBUILD_TESTING=OFF \\
    -DVULKAN=ON \\
    -DOPENGLES=ON \\
    -DUSING_GLES2=ON \\
    -DHEADLESS=OFF \\
    -DUNITTEST=OFF 2>&1 | tee "$CFG_LOG"

  # Pastikan CMake memilih FFmpeg PIC baru kita (bukan /usr/lib atau ABI lawan)
  local LINK_AUDIT="\${OUT_REPORT_DIR}/ffmpeg-link-check-\${ABI}.txt"
  {
    echo "Expected FFmpeg dir: $FFMPEG_TARGET_DIR"
    if [ -f "$BUILD_DIR/build.ninja" ]; then
      grep -oE "[^[:space:]]*libavcodec\\.a" "$BUILD_DIR/build.ninja" | sort -u || true
    fi
    grep -E "FFMPEG|libavcodec" "$BUILD_DIR/CMakeCache.txt" || true
  } > "$LINK_AUDIT"
  cat "$LINK_AUDIT"

  if [ -f "$BUILD_DIR/build.ninja" ]; then
    local MATCHED_AVCODEC
    MATCHED_AVCODEC="$(grep -oE "[^[:space:]]*libavcodec\\.a" "$BUILD_DIR/build.ninja" | sort -u || true)"
    if [ -z "$MATCHED_AVCODEC" ]; then
      echo "ERROR: CMake/Ninja tidak menautkan libavcodec.a untuk ABI $ABI (FFmpeg tidak boleh hilang)!" >&2
      return 1
    fi
    if ! printf '%s\\n' "$MATCHED_AVCODEC" | grep -qF "ffmpeg/android/\${PRIMARY_FFMPEG_SUBDIR}/lib/libavcodec.a"; then
      echo "ERROR: CMake memilih path libavcodec.a yang salah untuk $ABI: $MATCHED_AVCODEC" >&2
      return 1
    fi
  fi

  echo "==> Compiling ppsspp_jni for ABI=$ABI..."
  set +e
  "$CMAKE_BIN" --build "$BUILD_DIR" --target ppsspp_jni --parallel "$(nproc)" 2>&1 | tee "$BLD_LOG"
  local CMAKE_RC="\${PIPESTATUS[0]}"
  set -e

  if [ "$CMAKE_RC" -ne 0 ]; then
    if grep -iE "R_AARCH64_CONDBR19|R_AARCH64_ADR_PREL_PG_HI21|out of range|relocation truncated|recompile with -fPIC|text relocation" "$BLD_LOG"; then
      local STAMP_FILE="\${FFMPEG_CACHE_DIR}/\${ABI}/.nexora-ffmpeg-pic-stamp"
      local CUR_ASM="asm"
      if [ -f "$STAMP_FILE" ]; then
        CUR_ASM="$(grep -m1 '^ASM_MODE=' "$STAMP_FILE" | cut -d= -f2- || echo "asm")"
      fi
      if [ "$CUR_ASM" != "no-asm" ]; then
        echo "WARN: Linker mendeteksi error relokasi FFmpeg ($ABI, asm=$CUR_ASM). Membangun ulang FFmpeg PIC dengan --disable-asm (seluruh codec multimedia tetap aktif)..." >&2
        if ! build_ffmpeg_once "$ABI" "no-asm"; then
          echo "ERROR: Rebuild FFmpeg PIC no-asm gagal untuk ABI $ABI!" >&2
          return 1
        fi
        (cd "\${FFMPEG_CACHE_DIR}/\${ABI}/lib" && sha256sum "\${REQUIRED_FFMPEG_LIBS[@]}" > "\${FFMPEG_CACHE_DIR}/\${ABI}/.sha256sums")
        cat > "$STAMP_FILE" <<STAMP
ABI=\${ABI}
PIC=1
ASM_MODE=no-asm
NDK_VERSION=\${NDK_VERSION}
ANDROID_API=\${ANDROID_API}
PPSSPP_COMMIT=\${PPSSPP_COMMIT}
FFMPEG_COMMIT=\${FFMPEG_COMMIT}
BUILT_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
STAMP
        cp "$STAMP_FILE" "\${OUT_REPORT_DIR}/ffmpeg-stamp-\${ABI}.txt"
        install_ffmpeg_into_ppsspp_tree "$ABI" >/dev/null
        echo "==> Re-linking ppsspp_jni for ABI=$ABI with FFmpeg PIC (no-asm)..."
        "$CMAKE_BIN" --build "$BUILD_DIR" --target ppsspp_jni --parallel "$(nproc)" 2>&1 | tee -a "$BLD_LOG"
      else
        echo "ERROR: Linker error relokasi terjadi meski FFmpeg ($ABI) sudah mode no-asm!" >&2
        return 1
      fi
    else
      return "$CMAKE_RC"
    fi
  fi

  local SO_FILE
  SO_FILE="$(find "$BUILD_DIR" -name "libppsspp_jni.so" -type f | head -n1 || true)"
  if [ -z "$SO_FILE" ] || [ ! -s "$SO_FILE" ]; then
    echo "ERROR: libppsspp_jni.so tidak dihasilkan untuk ABI $ABI" >&2
    return 1
  fi

  local DEST_SO="$PROJECT_DIR/app/src/main/jniLibs/$ABI/libppsspp_jni.so"
  cp "$SO_FILE" "$DEST_SO"
  "$LLVM_STRIP" --strip-unneeded "$DEST_SO" || true
  local SO_SIZE
  SO_SIZE="$(file_size_bytes "$DEST_SO")"
  if [ "$SO_SIZE" -lt 102400 ]; then
    echo "ERROR: libppsspp_jni.so ($ABI) terlalu kecil ($SO_SIZE B) — dicurigai stub/kosong!" >&2
    rm -f "$DEST_SO"
    return 1
  fi
  echo "Staged libppsspp_jni.so for $ABI: $(ls -lh "$DEST_SO")"
  return 0
}

verify_abi_so() {
  local ABI="$1"
  local SO_PATH="$2"
  local ELF_REPORT="$OUT_REPORT_DIR/elf-ppsspp-$ABI.txt"
  local NEEDED_REPORT="$OUT_REPORT_DIR/needed-ppsspp-$ABI.txt"
  local SYM_REPORT="$OUT_REPORT_DIR/jni-symbols-$ABI.txt"

  test -s "$SO_PATH"
  local SO_SIZE
  SO_SIZE="$(file_size_bytes "$SO_PATH")"
  if [ "$SO_SIZE" -lt 102400 ]; then
    echo "ERROR: libppsspp_jni.so ($ABI) terlalu kecil ($SO_SIZE B)!" >&2
    exit 1
  fi

  "$READELF" -h "$SO_PATH" > "$ELF_REPORT"
  "$READELF" -d "$SO_PATH" > "$NEEDED_REPORT"

  if [ "$ABI" = "arm64-v8a" ]; then
    grep -q "ELF64" "$ELF_REPORT"
    grep -q "AArch64" "$ELF_REPORT"
  else
    grep -q "ELF32" "$ELF_REPORT"
    grep -qE "Machine:[[:space:]]+ARM$" "$ELF_REPORT"
    if grep -q "/system/lib64" "$NEEDED_REPORT"; then
      echo "ERROR: libppsspp_jni.so ARMv7 mereferensikan /system/lib64!" >&2
      exit 1
    fi
  fi

  if grep -qE "TEXTREL" "$NEEDED_REPORT"; then
    echo "ERROR: libppsspp_jni.so ($ABI) masih memiliki DT_TEXTREL / DF_TEXTREL (non-PIC)!" >&2
    exit 1
  fi
  if grep -qE "libc\\.so\\.6|ld-linux" "$NEEDED_REPORT"; then
    echo "ERROR: libppsspp_jni.so ($ABI) menautkan glibc non-Android!" >&2
    exit 1
  fi
  if grep -q "libc++_shared.so" "$NEEDED_REPORT"; then
    echo "ERROR: libppsspp_jni.so ($ABI) masih menautkan libc++_shared.so (gunakan ANDROID_STL=c++_static)!" >&2
    exit 1
  fi

  # Pastikan seluruh DT_NEEDED adalah library sistem Android Bionic yang dikenal (tanpa dependency native hilang)
  local NEEDED_LIBS
  NEEDED_LIBS="$(grep "NEEDED" "$NEEDED_REPORT" | sed -nE 's/.*\\[([^]]+)\\].*/\\1/p' || true)"
  echo "DT_NEEDED ($ABI): $(printf '%s' "$NEEDED_LIBS" | tr '\\n' ' ')"
  for dep in $NEEDED_LIBS; do
    case "$dep" in
      liblog.so|libdl.so|libm.so|libc.so|libandroid.so|libEGL.so|libGLESv2.so|libGLESv3.so|libOpenSLES.so|libz.so|libaaudio.so|libvulkan.so|libjnigraphics.so|libmediandk.so|libcamera2ndk.so|libnativewindow.so|libsync.so)
        ;;
      *)
        echo "ERROR: Dependency DT_NEEDED tidak dikenal / non-system pada libppsspp_jni.so ($ABI): $dep" >&2
        exit 1
        ;;
    esac
  done

  local SYM_COUNT=0
  "$LLVM_NM" -D --defined-only "$SO_PATH" | grep -E "JNI_OnLoad|Java_org_ppsspp_ppsspp_NativeApp_" > "$SYM_REPORT" || true
  SYM_COUNT="$(wc -l < "$SYM_REPORT" | tr -d ' ')"
  for req_sym in \\
    "JNI_OnLoad" \\
    "Java_org_ppsspp_ppsspp_NativeApp_init" \\
    "Java_org_ppsspp_ppsspp_NativeApp_shutdown" \\
    "Java_org_ppsspp_ppsspp_NativeApp_pause" \\
    "Java_org_ppsspp_ppsspp_NativeApp_resume" \\
    "Java_org_ppsspp_ppsspp_NativeApp_sendMessage"; do
    if ! grep -q "$req_sym" "$SYM_REPORT"; then
      echo "ERROR: Simbol wajib $req_sym tidak ditemukan di libppsspp_jni.so ($ABI)!" >&2
      exit 1
    fi
  done
  for opt_sym in \\
    "Java_org_ppsspp_ppsspp_NativeApp_key" \\
    "Java_org_ppsspp_ppsspp_NativeApp_axis" \\
    "Java_org_ppsspp_ppsspp_NativeApp_touch" \\
    "Java_org_ppsspp_ppsspp_NativeApp_audioInit" \\
    "Java_org_ppsspp_ppsspp_NativeApp_audioShutdown" \\
    "Java_org_ppsspp_ppsspp_NativeApp_displayInit" \\
    "Java_org_ppsspp_ppsspp_NativeApp_displayRender" \\
    "Java_org_ppsspp_ppsspp_NativeApp_backbufferResize" \\
    "Java_org_ppsspp_ppsspp_NativeApp_loadFile" \\
    "Java_org_ppsspp_ppsspp_NativeApp_queryConfig"; do
    if grep -q "$opt_sym" "$SYM_REPORT"; then
      echo "PASS: Simbol $opt_sym tersedia ($ABI)."
    else
      echo "WARN: Simbol opsional $opt_sym tidak diekspor ($ABI)."
    fi
  done

  local SHA
  SHA="$(sha256sum "$SO_PATH" | awk '{print $1}')"
  if [ "$ABI" = "arm64-v8a" ]; then
    SHA64="$SHA"
    SYM_COUNT_64="$SYM_COUNT"
  else
    SHA32="$SHA"
    SYM_COUNT_32="$SYM_COUNT"
  fi
}

stage_assets_and_write_manifests() {
  local ARM64_STATUS="$1"
  local ARMV7_STATUS="$2"
  local FFMPEG_ARM64_ASM="none"
  local FFMPEG_ARMV7_ASM="none"
  if [ -f "\${FFMPEG_CACHE_DIR}/arm64-v8a/.nexora-ffmpeg-pic-stamp" ]; then
    FFMPEG_ARM64_ASM="$(grep -m1 '^ASM_MODE=' "\${FFMPEG_CACHE_DIR}/arm64-v8a/.nexora-ffmpeg-pic-stamp" | cut -d= -f2- || echo "none")"
  fi
  if [ -f "\${FFMPEG_CACHE_DIR}/armeabi-v7a/.nexora-ffmpeg-pic-stamp" ]; then
    FFMPEG_ARMV7_ASM="$(grep -m1 '^ASM_MODE=' "\${FFMPEG_CACHE_DIR}/armeabi-v7a/.nexora-ffmpeg-pic-stamp" | cut -d= -f2- || echo "none")"
  fi

  local UNSUPPORTED_LIST=""
  if [ "$ARM64_STATUS" = "UNSUPPORTED" ]; then
    UNSUPPORTED_LIST="\\"arm64-v8a\\""
  fi
  if [ "$ARMV7_STATUS" = "UNSUPPORTED" ]; then
    if [ -n "$UNSUPPORTED_LIST" ]; then
      UNSUPPORTED_LIST="\${UNSUPPORTED_LIST}, \\"armeabi-v7a\\""
    else
      UNSUPPORTED_LIST="\\"armeabi-v7a\\""
    fi
  fi
  local UNSUPPORTED_ABIS_JSON="[\${UNSUPPORTED_LIST}]"

  # Salin runtime assets resmi PPSSPP (tanpa file game/BIOS)
  rm -rf "$PROJECT_DIR/app/src/main/assets/ppsspp"
  mkdir -p "$PROJECT_DIR/app/src/main/assets/ppsspp"
  cp -R "$WORK_DIR/assets/." "$PROJECT_DIR/app/src/main/assets/ppsspp/"

  if find "$PROJECT_DIR/app/src/main/assets/ppsspp" \\( -iname "*.iso" -o -iname "*.cso" -o -iname "*.pbp" -o -iname "*bios*" \\) | grep -q .; then
    echo "ERROR: Terdeteksi file game/BIOS terlarang di dalam aset PPSSPP!" >&2
    exit 1
  fi

  if [ -f "$WORK_DIR/LICENSE.TXT" ]; then
    cp "$WORK_DIR/LICENSE.TXT" "$OUT_REPORT_DIR/PPSSPP_LICENSE.TXT"
    cp "$WORK_DIR/LICENSE.TXT" "$PROJECT_DIR/app/src/main/assets/ppsspp/LICENSE.TXT"
  fi

  # Pastikan seluruh assets wajib resmi PPSSPP benar-benar tersedia & non-kosong
  for req_asset in "LICENSE.TXT" "ppge_atlas.zim" "ui_atlas.zim" "compat.ini"; do
    if [ ! -s "$PROJECT_DIR/app/src/main/assets/ppsspp/$req_asset" ]; then
      echo "ERROR: Asset wajib PPSSPP tidak ditemukan atau kosong: assets/ppsspp/$req_asset" >&2
      exit 1
    fi
  done

  local ASSET_SHA_LICENSE ASSET_SHA_PPGE ASSET_SHA_UI ASSET_SHA_COMPAT
  ASSET_SHA_LICENSE="$(sha256sum "$PROJECT_DIR/app/src/main/assets/ppsspp/LICENSE.TXT" | awk '{print $1}')"
  ASSET_SHA_PPGE="$(sha256sum "$PROJECT_DIR/app/src/main/assets/ppsspp/ppge_atlas.zim" | awk '{print $1}')"
  ASSET_SHA_UI="$(sha256sum "$PROJECT_DIR/app/src/main/assets/ppsspp/ui_atlas.zim" | awk '{print $1}')"
  ASSET_SHA_COMPAT="$(sha256sum "$PROJECT_DIR/app/src/main/assets/ppsspp/compat.ini" | awk '{print $1}')"

  local ASSET_SIZE_LICENSE ASSET_SIZE_PPGE ASSET_SIZE_UI ASSET_SIZE_COMPAT
  ASSET_SIZE_LICENSE="$(file_size_bytes "$PROJECT_DIR/app/src/main/assets/ppsspp/LICENSE.TXT")"
  ASSET_SIZE_PPGE="$(file_size_bytes "$PROJECT_DIR/app/src/main/assets/ppsspp/ppge_atlas.zim")"
  ASSET_SIZE_UI="$(file_size_bytes "$PROJECT_DIR/app/src/main/assets/ppsspp/ui_atlas.zim")"
  ASSET_SIZE_COMPAT="$(file_size_bytes "$PROJECT_DIR/app/src/main/assets/ppsspp/compat.ini")"

  cat > "$PROJECT_DIR/app/src/main/assets/ppsspp/nexora_ppsspp_manifest.json" <<JSON
{
  "repository": "$PPSSPP_REPO",
  "pinnedRef": "$PPSSPP_REF",
  "commit": "$PPSSPP_COMMIT",
  "ffmpegCommit": "$FFMPEG_COMMIT",
  "ffmpegPic": true,
  "ffmpegArm64AsmMode": "$FFMPEG_ARM64_ASM",
  "ffmpegArmv7AsmMode": "$FFMPEG_ARMV7_ASM",
  "license": "GPL-2.0-or-later",
  "stl": "c++_static",
  "minSdk": $ANDROID_API,
  "arm64Status": "$ARM64_STATUS",
  "armv7Status": "$ARMV7_STATUS",
  "unsupportedAbis": $UNSUPPORTED_ABIS_JSON,
  "requiredAssets": {
    "LICENSE.TXT": "$ASSET_SHA_LICENSE",
    "ppge_atlas.zim": "$ASSET_SHA_PPGE",
    "ui_atlas.zim": "$ASSET_SHA_UI",
    "compat.ini": "$ASSET_SHA_COMPAT"
  },
  "requiredAssetSizes": {
    "LICENSE.TXT": $ASSET_SIZE_LICENSE,
    "ppge_atlas.zim": $ASSET_SIZE_PPGE,
    "ui_atlas.zim": $ASSET_SIZE_UI,
    "compat.ini": $ASSET_SIZE_COMPAT
  }
}
JSON

  cat > "$OUT_REPORT_DIR/ppsspp-build-manifest.json" <<JSON
{
  "repository": "$PPSSPP_REPO",
  "pinnedRef": "$PPSSPP_REF",
  "commit": "$PPSSPP_COMMIT",
  "ffmpegCommit": "$FFMPEG_COMMIT",
  "ffmpegPicVerified": true,
  "ffmpegArm64AsmMode": "$FFMPEG_ARM64_ASM",
  "ffmpegArmv7AsmMode": "$FFMPEG_ARMV7_ASM",
  "license": "GPL-2.0-or-later",
  "stl": "c++_static",
  "minSdk": $ANDROID_API,
  "ndk": "$NDK_VERSION",
  "cmake": "3.22.1",
  "targetAbi": "$TARGET_ABI",
  "arm64Status": "$ARM64_STATUS",
  "armv7Status": "$ARMV7_STATUS",
  "unsupportedAbis": $UNSUPPORTED_ABIS_JSON,
  "arm64Sha256": "$SHA64",
  "armv7Sha256": "$SHA32",
  "arm64JniSymbols": $SYM_COUNT_64,
  "armv7JniSymbols": $SYM_COUNT_32,
  "distinctAbis": true
}
JSON

  echo "PASS: PPSSPP native core staged cleanly (ref=$PPSSPP_REF commit=$PPSSPP_COMMIT ffmpeg=$FFMPEG_COMMIT arm64=$ARM64_STATUS armv7=$ARMV7_STATUS jni64=$SYM_COUNT_64 jni32=$SYM_COUNT_32)."
}

# === Eksekusi Mode ===
PPSSPP_COMMIT=""
FFMPEG_COMMIT=""
ARM64_STATUS="SKIPPED"
ARMV7_STATUS="SKIPPED"
SHA64=""
SHA32=""
SYM_COUNT_64=0
SYM_COUNT_32=0

if [ "$PPSSPP_BUILD_MODE" = "prepare" ]; then
  prepare_ppsspp_source
  exit 0
fi

if [ "$PPSSPP_BUILD_MODE" = "full" ]; then
  prepare_ppsspp_source
else
  resolve_ppsspp_source_metadata
fi

if [ "$PPSSPP_BUILD_MODE" = "ffmpeg" ]; then
  if [ "$TARGET_ABI" = "all" ] || [ "$TARGET_ABI" = "arm64-v8a" ]; then
    build_ffmpeg_pic_for_abi "arm64-v8a"
  fi
  if [ "$TARGET_ABI" = "all" ] || [ "$TARGET_ABI" = "armeabi-v7a" ]; then
    build_ffmpeg_pic_for_abi "armeabi-v7a"
  fi
  exit 0
fi

if [ "$PPSSPP_BUILD_MODE" = "full" ] || [ "$PPSSPP_BUILD_MODE" = "ppsspp" ]; then
  if [ "$TARGET_ABI" = "all" ] || [ "$TARGET_ABI" = "arm64-v8a" ]; then
    if [ "$PPSSPP_BUILD_MODE" = "full" ]; then
      build_ffmpeg_pic_for_abi "arm64-v8a"
    fi
    if build_ppsspp_for_abi "arm64-v8a"; then
      ARM64_STATUS="BUILT"
    else
      ARM64_STATUS="UNSUPPORTED"
      rm -f "$PROJECT_DIR/app/src/main/jniLibs/arm64-v8a/libppsspp_jni.so"
      if [ "$TARGET_ABI" = "arm64-v8a" ] || [ "$REQUIRE_ARM64" = "1" ]; then
        echo "ERROR: Build wajib arm64-v8a libppsspp_jni.so gagal (tidak boleh melanjutkan tanpa PSP Core ARM64)." >&2
        exit 1
      fi
    fi
  fi
  if [ "$TARGET_ABI" = "all" ] || [ "$TARGET_ABI" = "armeabi-v7a" ]; then
    if [ "$PPSSPP_BUILD_MODE" = "full" ]; then
      build_ffmpeg_pic_for_abi "armeabi-v7a"
    fi
    if build_ppsspp_for_abi "armeabi-v7a"; then
      ARMV7_STATUS="BUILT"
    else
      ARMV7_STATUS="UNSUPPORTED"
      rm -f "$PROJECT_DIR/app/src/main/jniLibs/armeabi-v7a/libppsspp_jni.so"
      if [ "$TARGET_ABI" = "armeabi-v7a" ] || [ "$REQUIRE_ARMV7" = "1" ]; then
        echo "ERROR: Build wajib armeabi-v7a libppsspp_jni.so gagal (tidak boleh melanjutkan tanpa PSP Core ARMv7)." >&2
        exit 1
      fi
    fi
  fi
  if [ "$PPSSPP_BUILD_MODE" = "ppsspp" ]; then
    if [ "$TARGET_ABI" = "arm64-v8a" ]; then
      verify_abi_so "arm64-v8a" "$PROJECT_DIR/app/src/main/jniLibs/arm64-v8a/libppsspp_jni.so"
    elif [ "$TARGET_ABI" = "armeabi-v7a" ]; then
      verify_abi_so "armeabi-v7a" "$PROJECT_DIR/app/src/main/jniLibs/armeabi-v7a/libppsspp_jni.so"
    fi
    exit 0
  fi
fi

ARM64_SO="$PROJECT_DIR/app/src/main/jniLibs/arm64-v8a/libppsspp_jni.so"
ARM32_SO="$PROJECT_DIR/app/src/main/jniLibs/armeabi-v7a/libppsspp_jni.so"

if [ "$PPSSPP_BUILD_MODE" = "verify" ]; then
  if [ -s "$ARM64_SO" ]; then
    ARM64_STATUS="BUILT"
  elif [ "$REQUIRE_ARM64" = "1" ]; then
    echo "ERROR: libppsspp_jni.so arm64-v8a tidak ditemukan saat verifikasi!" >&2
    exit 1
  else
    ARM64_STATUS="UNSUPPORTED"
  fi
  if [ -s "$ARM32_SO" ]; then
    ARMV7_STATUS="BUILT"
  elif [ "$REQUIRE_ARMV7" = "1" ]; then
    echo "ERROR: libppsspp_jni.so armeabi-v7a tidak ditemukan saat verifikasi!" >&2
    exit 1
  else
    ARMV7_STATUS="UNSUPPORTED"
  fi
fi

if [ "$ARM64_STATUS" != "BUILT" ] && [ "$ARMV7_STATUS" != "BUILT" ]; then
  echo "ERROR: Tidak ada ABI PPSSPP yang berhasil dikompilasi (arm64=$ARM64_STATUS, armv7=$ARMV7_STATUS)." >&2
  exit 1
fi

if [ "$ARM64_STATUS" = "BUILT" ]; then
  verify_abi_so "arm64-v8a" "$ARM64_SO"
fi
if [ "$ARMV7_STATUS" = "BUILT" ]; then
  verify_abi_so "armeabi-v7a" "$ARM32_SO"
fi
if [ "$ARM64_STATUS" = "BUILT" ] && [ "$ARMV7_STATUS" = "BUILT" ] && [ "$SHA64" = "$SHA32" ]; then
  echo "ERROR: libppsspp_jni.so untuk arm64-v8a dan armeabi-v7a identik!" >&2
  exit 1
fi

stage_assets_and_write_manifests "$ARM64_STATUS" "$ARMV7_STATUS"
`,
  },
];
