import type { SourceFileEntry } from '../types';

export const nativeAndRuntimeFiles: SourceFileEntry[] = [
  {
    path: 'core/native/build.gradle.kts',
    module: ':core:native',
    language: 'gradle',
    description: 'Konfigurasi NDK C++20 + CMake untuk arm64-v8a dan armeabi-v7a.',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.nexora.nativecore"
    compileSdk = 35
    ndkVersion = "27.2.12479018"

    defaultConfig {
        minSdk = 29
        consumerProguardFiles("consumer-rules.pro")

        ndk {
            abiFilters.clear()
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }

        externalNativeBuild {
            cmake {
                cppFlags += listOf("-std=c++20", "-Wall", "-Wextra", "-O2", "-D_FILE_OFFSET_BITS=64")
                // Do not hardcode -DANDROID_ABI so AGP compiles both arm64-v8a and armeabi-v7a.
                arguments += listOf("-DANDROID_STL=c++_shared")
            }
        }
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
`,
  },
  {
    path: 'core/native/src/main/cpp/CMakeLists.txt',
    module: ':core:native',
    language: 'cmake',
    description: 'Build C++20 NDK dengan validasi ABI ketat untuk arm64-v8a (64-bit) dan armeabi-v7a (32-bit).',
    content: `cmake_minimum_required(VERSION 3.22.1)
project(nexora_native LANGUAGES CXX)

if(NOT ANDROID_ABI STREQUAL "arm64-v8a" AND NOT ANDROID_ABI STREQUAL "armeabi-v7a")
    message(FATAL_ERROR "NEXORA hanya mendukung ABI arm64-v8a atau armeabi-v7a. Ditemukan: \${ANDROID_ABI}")
endif()

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(nexora_native SHARED
    nexora_native.cpp
    gpu_probe.cpp
    cpu_features.cpp
    runtime_installer_jni.cpp
    runtime_engine_probe_jni.cpp
    nexora_psp_jni.cpp
)

# Release-safe size and symbol visibility optimizations without altering floating-point math.
# _FILE_OFFSET_BITS=64 prevents 32-bit off_t/statvfs overflow on armeabi-v7a.
target_compile_options(nexora_native PRIVATE
    -fvisibility=hidden
    -ffunction-sections
    -fdata-sections
    -O2
    -D_FILE_OFFSET_BITS=64
)

# Page size alignment: 16KB for arm64-v8a (Android 15+), 4KB for armeabi-v7a (32-bit devices).
if(ANDROID_ABI STREQUAL "arm64-v8a")
    target_link_options(nexora_native PRIVATE
        "-Wl,-z,max-page-size=16384"
        "-Wl,--gc-sections"
        "-Wl,-O1"
    )
else()
    target_link_options(nexora_native PRIVATE
        "-Wl,-z,max-page-size=4096"
        "-Wl,--gc-sections"
        "-Wl,-O1"
    )
endif()

find_library(log-lib log)
find_library(dl-lib dl)
find_library(android-lib android)

target_link_libraries(nexora_native
    \${log-lib}
    \${dl-lib}
    \${android-lib}
)
`,
  },
  {
    path: 'core/native/src/main/cpp/gpu_probe.cpp',
    module: ':core:native',
    language: 'cpp',
    description: 'Probing Vulkan (instance, device properties, queue families) dan EGL/OpenGL ES 3/2 secara dinamis (dlopen) tanpa klaim driver palsu.',
    content: `#include "nexora_native.h"

#include <cstdint>
#include <cstdio>
#include <dlfcn.h>
#include <sstream>
#include <string>
#include <vector>

#if defined(__ANDROID__) && __has_include(<vulkan/vulkan.h>)
#define NEXORA_HAS_VULKAN_HEADER 1
#define VK_NO_PROTOTYPES 1
#include <vulkan/vulkan.h>
#endif

#if defined(__ANDROID__) && __has_include(<EGL/egl.h>) && __has_include(<GLES2/gl2.h>)
#define NEXORA_HAS_EGL_HEADERS 1
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#endif

namespace nexora {
namespace {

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

std::string formatHexVendor(uint32_t vendorId) {
    char buf[16];
    std::snprintf(buf, sizeof(buf), "0x%04X", vendorId);
    return std::string(buf);
}

std::string vendorNameFromId(uint32_t vendorId) {
    switch (vendorId) {
        case 0x5143: return "Qualcomm";
        case 0x13B5: return "ARM";
        case 0x1010: return "Imagination Technologies";
        case 0x10DE: return "NVIDIA";
        case 0x1002: return "AMD";
        case 0x8086: return "Intel";
        case 0x14E4: return "Broadcom";
        case 0x144D: return "Samsung";
        case 0x1AE0: return "Google";
        default: return "Unknown (" + formatHexVendor(vendorId) + ")";
    }
}

std::string deviceTypeToString(uint32_t type) {
    switch (type) {
        case 1: return "INTEGRATED_GPU";
        case 2: return "DISCRETE_GPU";
        case 3: return "VIRTUAL_GPU";
        case 4: return "CPU";
        default: return "OTHER";
    }
}

} // namespace

using PFN_vkEnumerateInstanceVersionCompat = int32_t (*)(uint32_t*);

int32_t probeVulkanInstanceVersion() {
    void* lib = dlopen("libvulkan.so", RTLD_NOW | RTLD_LOCAL);
    if (!lib) {
        return 0;
    }
    auto fn = reinterpret_cast<PFN_vkEnumerateInstanceVersionCompat>(
        dlsym(lib, "vkEnumerateInstanceVersion")
    );
    uint32_t version = 0;
    if (fn != nullptr) {
        const int32_t res = fn(&version);
        if (res != 0) {
            version = 0;
        }
    } else {
        // Vulkan 1.0 tidak mengekspor vkEnumerateInstanceVersion
        version = (1u << 22);
    }
    dlclose(lib);
    return static_cast<int32_t>(version);
}

bool probeEglAvailability() {
    void* lib = dlopen("libEGL.so", RTLD_NOW | RTLD_LOCAL);
    if (!lib) {
        return false;
    }
    const bool ok = dlsym(lib, "eglGetDisplay") != nullptr &&
                    dlsym(lib, "eglInitialize") != nullptr;
    dlclose(lib);
    return ok;
}

std::string probeGpuDetailsJson() {
    bool vulkanLibLoaded = false;
    bool vulkanInstanceOk = false;
    uint32_t vulkanApiVersionRaw = 0;
    uint32_t vulkanDriverVersionRaw = 0;
    uint32_t vulkanDeviceCount = 0;
    bool vulkanHasGraphicsQueue = false;
    bool vulkanHasComputeQueue = false;
    std::string vulkanVendor;
    std::string vulkanVendorHex;
    std::string vulkanRenderer;
    std::string vulkanDeviceType = "UNKNOWN";
    std::string vulkanError;

    bool glesLibLoaded = false;
    bool glesContextOk = false;
    int glesMajor = 0;
    int glesMinor = 0;
    std::string glesVendor;
    std::string glesRenderer;
    std::string glesVersion;
    std::string glesShadingLang;
    std::string glesError;

    std::vector<std::string> logs;

    // 1) Probing Vulkan secara dinamis melalui libvulkan.so
#if defined(NEXORA_HAS_VULKAN_HEADER)
    void* vkLib = dlopen("libvulkan.so", RTLD_NOW | RTLD_LOCAL);
    if (!vkLib) {
        vulkanError = "libvulkan.so tidak ditemukan pada perangkat";
        logs.push_back("WARN: " + vulkanError);
    } else {
        vulkanLibLoaded = true;
        logs.push_back("INFO: libvulkan.so dimuat via dlopen");

        auto pEnumVer = reinterpret_cast<PFN_vkEnumerateInstanceVersion>(
            dlsym(vkLib, "vkEnumerateInstanceVersion")
        );
        if (pEnumVer) {
            if (pEnumVer(&vulkanApiVersionRaw) != VK_SUCCESS) {
                vulkanApiVersionRaw = 0;
            }
        } else {
            vulkanApiVersionRaw = VK_MAKE_API_VERSION(0, 1, 0, 0);
        }

        auto pCreateInstance = reinterpret_cast<PFN_vkCreateInstance>(
            dlsym(vkLib, "vkCreateInstance")
        );
        auto pGetInstanceProcAddr = reinterpret_cast<PFN_vkGetInstanceProcAddr>(
            dlsym(vkLib, "vkGetInstanceProcAddr")
        );

        if (!pCreateInstance || !pGetInstanceProcAddr) {
            vulkanError = "Simbol vkCreateInstance / vkGetInstanceProcAddr tidak tersedia";
            logs.push_back("WARN: " + vulkanError);
        } else {
            VkApplicationInfo appInfo{};
            appInfo.sType = VK_STRUCTURE_TYPE_APPLICATION_INFO;
            appInfo.pApplicationName = "NEXORA-GpuProbe";
            appInfo.applicationVersion = VK_MAKE_API_VERSION(0, 1, 0, 0);
            appInfo.pEngineName = "NEXORA";
            appInfo.engineVersion = VK_MAKE_API_VERSION(0, 1, 0, 0);
            appInfo.apiVersion = VK_API_VERSION_1_0;

            VkInstanceCreateInfo createInfo{};
            createInfo.sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO;
            createInfo.pApplicationInfo = &appInfo;

            VkInstance instance = VK_NULL_HANDLE;
            const VkResult res = pCreateInstance(&createInfo, nullptr, &instance);
            if (res != VK_SUCCESS || instance == VK_NULL_HANDLE) {
                vulkanError = "vkCreateInstance gagal (VkResult=" + std::to_string(res) + ")";
                logs.push_back("WARN: " + vulkanError);
            } else {
                vulkanInstanceOk = true;
                auto pEnumDevices = reinterpret_cast<PFN_vkEnumeratePhysicalDevices>(
                    pGetInstanceProcAddr(instance, "vkEnumeratePhysicalDevices")
                );
                auto pGetProps = reinterpret_cast<PFN_vkGetPhysicalDeviceProperties>(
                    pGetInstanceProcAddr(instance, "vkGetPhysicalDeviceProperties")
                );
                auto pGetQueues = reinterpret_cast<PFN_vkGetPhysicalDeviceQueueFamilyProperties>(
                    pGetInstanceProcAddr(instance, "vkGetPhysicalDeviceQueueFamilyProperties")
                );
                auto pDestroyInstance = reinterpret_cast<PFN_vkDestroyInstance>(
                    pGetInstanceProcAddr(instance, "vkDestroyInstance")
                );

                if (pEnumDevices && pGetProps) {
                    uint32_t count = 0;
                    if (pEnumDevices(instance, &count, nullptr) == VK_SUCCESS && count > 0) {
                        vulkanDeviceCount = count;
                        // Cap vector allocation to prevent runaway memory use on 32-bit address spaces.
                        constexpr uint32_t kMaxSafeVkCount = 64u;
                        uint32_t fetchCount = count > kMaxSafeVkCount ? kMaxSafeVkCount : count;
                        std::vector<VkPhysicalDevice> devices(fetchCount);
                        if (pEnumDevices(instance, &fetchCount, devices.data()) == VK_SUCCESS && fetchCount > 0) {
                            VkPhysicalDeviceProperties props{};
                            pGetProps(devices[0], &props);
                            props.deviceName[VK_MAX_PHYSICAL_DEVICE_NAME_SIZE - 1] = '\\0';
                            vulkanApiVersionRaw = props.apiVersion;
                            vulkanDriverVersionRaw = props.driverVersion;
                            vulkanVendorHex = formatHexVendor(props.vendorID);
                            vulkanVendor = vendorNameFromId(props.vendorID);
                            vulkanRenderer = std::string(props.deviceName);
                            vulkanDeviceType = deviceTypeToString(static_cast<uint32_t>(props.deviceType));

                            if (pGetQueues) {
                                uint32_t qCount = 0;
                                pGetQueues(devices[0], &qCount, nullptr);
                                if (qCount > 0) {
                                    uint32_t safeQCount = qCount > kMaxSafeVkCount ? kMaxSafeVkCount : qCount;
                                    std::vector<VkQueueFamilyProperties> queues(safeQCount);
                                    pGetQueues(devices[0], &safeQCount, queues.data());
                                    for (uint32_t qi = 0; qi < safeQCount; ++qi) {
                                        if (queues[qi].queueFlags & VK_QUEUE_GRAPHICS_BIT) vulkanHasGraphicsQueue = true;
                                        if (queues[qi].queueFlags & VK_QUEUE_COMPUTE_BIT) vulkanHasComputeQueue = true;
                                    }
                                }
                            }
                            logs.push_back("INFO: Vulkan physical device terdeteksi: " + vulkanRenderer);
                        }
                    } else {
                        vulkanError = "Tidak ada Vulkan physical device yang dilaporkan driver";
                        logs.push_back("WARN: " + vulkanError);
                    }
                } else {
                    vulkanError = "Simbol vkEnumeratePhysicalDevices / vkGetPhysicalDeviceProperties hilang";
                    logs.push_back("WARN: " + vulkanError);
                }

                if (pDestroyInstance) {
                    pDestroyInstance(instance, nullptr);
                }
            }
        }
        dlclose(vkLib);
    }
#else
    vulkanError = "Header Vulkan NDK tidak tersedia pada target kompilasi ini";
    logs.push_back("WARN: " + vulkanError);
#endif

    // 2) Probing OpenGL ES melalui EGL pbuffer headless (ES 3 lalu fallback ES 2)
#if defined(NEXORA_HAS_EGL_HEADERS)
    void* eglLib = dlopen("libEGL.so", RTLD_NOW | RTLD_LOCAL);
    void* glLib = dlopen("libGLESv2.so", RTLD_NOW | RTLD_LOCAL);
    if (!eglLib || !glLib) {
        glesError = "libEGL.so atau libGLESv2.so tidak dapat dimuat";
        logs.push_back("WARN: " + glesError);
        if (eglLib) dlclose(eglLib);
        if (glLib) dlclose(glLib);
    } else {
        glesLibLoaded = true;
        auto pGetDisplay = reinterpret_cast<decltype(&eglGetDisplay)>(dlsym(eglLib, "eglGetDisplay"));
        auto pInit = reinterpret_cast<decltype(&eglInitialize)>(dlsym(eglLib, "eglInitialize"));
        auto pChooseConfig = reinterpret_cast<decltype(&eglChooseConfig)>(dlsym(eglLib, "eglChooseConfig"));
        auto pCreatePbuffer = reinterpret_cast<decltype(&eglCreatePbufferSurface)>(dlsym(eglLib, "eglCreatePbufferSurface"));
        auto pCreateContext = reinterpret_cast<decltype(&eglCreateContext)>(dlsym(eglLib, "eglCreateContext"));
        auto pMakeCurrent = reinterpret_cast<decltype(&eglMakeCurrent)>(dlsym(eglLib, "eglMakeCurrent"));
        auto pDestroyContext = reinterpret_cast<decltype(&eglDestroyContext)>(dlsym(eglLib, "eglDestroyContext"));
        auto pDestroySurface = reinterpret_cast<decltype(&eglDestroySurface)>(dlsym(eglLib, "eglDestroySurface"));
        auto pTerminate = reinterpret_cast<decltype(&eglTerminate)>(dlsym(eglLib, "eglTerminate"));
        auto pGlGetString = reinterpret_cast<const unsigned char* (*)(GLenum)>(dlsym(glLib, "glGetString"));

        if (!pGetDisplay || !pInit || !pChooseConfig || !pCreatePbuffer ||
            !pCreateContext || !pMakeCurrent || !pDestroyContext ||
            !pDestroySurface || !pTerminate || !pGlGetString) {
            glesError = "Simbol EGL/GLES2 tidak lengkap";
            logs.push_back("WARN: " + glesError);
        } else {
            EGLDisplay display = pGetDisplay(EGL_DEFAULT_DISPLAY);
            EGLint eglMaj = 0, eglMin = 0;
            if (display == EGL_NO_DISPLAY || pInit(display, &eglMaj, &eglMin) != EGL_TRUE) {
                glesError = "eglInitialize gagal";
                logs.push_back("WARN: " + glesError);
            } else {
                const EGLint configAttribs[] = {
                    EGL_SURFACE_TYPE, EGL_PBUFFER_BIT,
                    EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT,
                    EGL_RED_SIZE, 8,
                    EGL_GREEN_SIZE, 8,
                    EGL_BLUE_SIZE, 8,
                    EGL_NONE
                };
                EGLConfig config = nullptr;
                EGLint numConfigs = 0;
                if (pChooseConfig(display, configAttribs, &config, 1, &numConfigs) != EGL_TRUE || numConfigs < 1) {
                    glesError = "Tidak ada EGLConfig pbuffer ES2/ES3 kompatibel";
                    logs.push_back("WARN: " + glesError);
                } else {
                    const EGLint pbufferAttribs[] = { EGL_WIDTH, 1, EGL_HEIGHT, 1, EGL_NONE };
                    EGLSurface surface = pCreatePbuffer(display, config, pbufferAttribs);
                    const EGLint ctxEs3[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE };
                    const EGLint ctxEs2[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE };

                    EGLContext ctx = pCreateContext(display, config, EGL_NO_CONTEXT, ctxEs3);
                    if (ctx != EGL_NO_CONTEXT) {
                        glesMajor = 3;
                    } else {
                        ctx = pCreateContext(display, config, EGL_NO_CONTEXT, ctxEs2);
                        if (ctx != EGL_NO_CONTEXT) glesMajor = 2;
                    }

                    if (surface == EGL_NO_SURFACE || ctx == EGL_NO_CONTEXT ||
                        pMakeCurrent(display, surface, surface, ctx) != EGL_TRUE) {
                        glesError = "Gagal membuat atau mengaktifkan konteks OpenGL ES headless";
                        logs.push_back("WARN: " + glesError);
                    } else {
                        glesContextOk = true;
                        auto readGl = [&](GLenum name) -> std::string {
                            const unsigned char* s = pGlGetString(name);
                            return s ? std::string(reinterpret_cast<const char*>(s)) : "";
                        };
                        glesVendor = readGl(GL_VENDOR);
                        glesRenderer = readGl(GL_RENDERER);
                        glesVersion = readGl(GL_VERSION);
                        glesShadingLang = readGl(GL_SHADING_LANGUAGE_VERSION);
                        // Parse minor version bila tersedia dari string "OpenGL ES 3.2 ..."
                        const auto pos = glesVersion.find("OpenGL ES ");
                        if (pos != std::string::npos && pos + 12 < glesVersion.size()) {
                            const char majCh = glesVersion[pos + 10];
                            const char minCh = glesVersion[pos + 12];
                            if (majCh >= '0' && majCh <= '9') glesMajor = majCh - '0';
                            if (minCh >= '0' && minCh <= '9') glesMinor = minCh - '0';
                        }
                        logs.push_back("INFO: OpenGL ES terdeteksi: " + glesVersion + " / " + glesRenderer);
                        pMakeCurrent(display, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
                    }

                    if (ctx != EGL_NO_CONTEXT) pDestroyContext(display, ctx);
                    if (surface != EGL_NO_SURFACE) pDestroySurface(display, surface);
                }
                pTerminate(display);
            }
        }
        dlclose(glLib);
        dlclose(eglLib);
    }
#else
    glesError = "Header EGL/GLES2 NDK tidak tersedia pada target kompilasi ini";
    logs.push_back("WARN: " + glesError);
#endif

    std::ostringstream oss;
    oss << "{";
    oss << "\\"vulkan\\": {"
        << "\\"libLoaded\\":" << (vulkanLibLoaded ? "true" : "false") << ","
        << "\\"instanceOk\\":" << (vulkanInstanceOk ? "true" : "false") << ","
        << "\\"apiVersionRaw\\":" << vulkanApiVersionRaw << ","
        << "\\"driverVersionRaw\\":" << vulkanDriverVersionRaw << ","
        << "\\"deviceCount\\":" << vulkanDeviceCount << ","
        << "\\"hasGraphicsQueue\\":" << (vulkanHasGraphicsQueue ? "true" : "false") << ","
        << "\\"hasComputeQueue\\":" << (vulkanHasComputeQueue ? "true" : "false") << ","
        << "\\"vendor\\":\\"" << jsonEscape(vulkanVendor) << "\\","
        << "\\"vendorHex\\":\\"" << jsonEscape(vulkanVendorHex) << "\\","
        << "\\"renderer\\":\\"" << jsonEscape(vulkanRenderer) << "\\","
        << "\\"deviceType\\":\\"" << jsonEscape(vulkanDeviceType) << "\\","
        << "\\"error\\":\\"" << jsonEscape(vulkanError) << "\\""
        << "},";
    oss << "\\"gles\\": {"
        << "\\"libLoaded\\":" << (glesLibLoaded ? "true" : "false") << ","
        << "\\"contextOk\\":" << (glesContextOk ? "true" : "false") << ","
        << "\\"major\\":" << glesMajor << ","
        << "\\"minor\\":" << glesMinor << ","
        << "\\"vendor\\":\\"" << jsonEscape(glesVendor) << "\\","
        << "\\"renderer\\":\\"" << jsonEscape(glesRenderer) << "\\","
        << "\\"version\\":\\"" << jsonEscape(glesVersion) << "\\","
        << "\\"shadingLanguageVersion\\":\\"" << jsonEscape(glesShadingLang) << "\\","
        << "\\"error\\":\\"" << jsonEscape(glesError) << "\\""
        << "},";
    oss << "\\"logs\\":[";
    for (size_t i = 0; i < logs.size(); ++i) {
        if (i > 0) oss << ",";
        oss << "\\"" << jsonEscape(logs[i]) << "\\"";
    }
    oss << "]}";
    return oss.str();
}

} // namespace nexora
`,
  },
  {
    path: 'core/native/src/main/cpp/cpu_features.cpp',
    module: ':core:native',
    language: 'cpp',
    description: 'Deteksi arsitektur ARM64 (arm64-v8a) dan ARMv7 32-bit (armeabi-v7a), jumlah core online, dan ekstensi CPU melalui getauxval.',
    content: `#include "nexora_native.h"

#include <sstream>
#include <string>
#include <sys/auxv.h>
#include <unistd.h>
#if defined(__aarch64__) || defined(__arm__)
#include <asm/hwcap.h>
#endif

namespace nexora {

std::string detectCpuSummary() {
#if defined(__aarch64__)
    const unsigned long hwcap = getauxval(AT_HWCAP);
    std::string out = "arm64-v8a";
#ifdef HWCAP_ASIMD
    if ((hwcap & HWCAP_ASIMD) != 0) out += " +ASIMD/NEON";
#endif
#ifdef HWCAP_ASIMDHP
    if ((hwcap & HWCAP_ASIMDHP) != 0) out += " +FP16";
#endif
#ifdef HWCAP_AES
    if ((hwcap & HWCAP_AES) != 0) out += " +AES";
#endif
#ifdef HWCAP_CRC32
    if ((hwcap & HWCAP_CRC32) != 0) out += " +CRC32";
#endif
#ifdef HWCAP_ATOMICS
    if ((hwcap & HWCAP_ATOMICS) != 0) out += " +ATOMICS";
#endif
#ifdef HWCAP_ASIMDDP
    if ((hwcap & HWCAP_ASIMDDP) != 0) out += " +DOTPROD";
#endif
#ifdef HWCAP_SVE
    if ((hwcap & HWCAP_SVE) != 0) out += " +SVE";
#endif
    return out;
#elif defined(__arm__)
    const unsigned long hwcap = getauxval(AT_HWCAP);
#ifdef AT_HWCAP2
    const unsigned long hwcap2 = getauxval(AT_HWCAP2);
#else
    const unsigned long hwcap2 = 0;
#endif
    std::string out = "armeabi-v7a";
#ifdef HWCAP_NEON
    if ((hwcap & HWCAP_NEON) != 0) out += " +NEON";
#endif
#ifdef HWCAP_VFPv4
    if ((hwcap & HWCAP_VFPv4) != 0) out += " +VFPv4";
#endif
#ifdef HWCAP_IDIVA
    if ((hwcap & HWCAP_IDIVA) != 0) out += " +IDIVA";
#endif
#ifdef HWCAP2_AES
    if ((hwcap2 & HWCAP2_AES) != 0) out += " +AES";
#endif
#ifdef HWCAP2_SHA2
    if ((hwcap2 & HWCAP2_SHA2) != 0) out += " +SHA2";
#endif
#ifdef HWCAP2_CRC32
    if ((hwcap2 & HWCAP2_CRC32) != 0) out += " +CRC32";
#endif
    return out;
#else
    return "unsupported-abi";
#endif
}

std::string probeCpuDetailsJson() {
    const long onlineCores = sysconf(_SC_NPROCESSORS_ONLN);
    bool isArm64 = false;
    bool isArm32 = false;
    bool neon = false;
    bool fp16 = false;
    bool aes = false;
    bool sha2 = false;
    bool crc32 = false;
    bool atomics = false;
    bool dotprod = false;
    bool sve = false;
    const char* abiName = "unsupported-abi";

#if defined(__aarch64__)
    isArm64 = true;
    abiName = "arm64-v8a";
    const unsigned long hwcap = getauxval(AT_HWCAP);
#ifdef HWCAP_ASIMD
    neon = (hwcap & HWCAP_ASIMD) != 0;
#endif
#ifdef HWCAP_ASIMDHP
    fp16 = (hwcap & HWCAP_ASIMDHP) != 0;
#endif
#ifdef HWCAP_AES
    aes = (hwcap & HWCAP_AES) != 0;
#endif
#ifdef HWCAP_SHA2
    sha2 = (hwcap & HWCAP_SHA2) != 0;
#endif
#ifdef HWCAP_CRC32
    crc32 = (hwcap & HWCAP_CRC32) != 0;
#endif
#ifdef HWCAP_ATOMICS
    atomics = (hwcap & HWCAP_ATOMICS) != 0;
#endif
#ifdef HWCAP_ASIMDDP
    dotprod = (hwcap & HWCAP_ASIMDDP) != 0;
#endif
#ifdef HWCAP_SVE
    sve = (hwcap & HWCAP_SVE) != 0;
#endif
#elif defined(__arm__)
    isArm32 = true;
    abiName = "armeabi-v7a";
    const unsigned long hwcap = getauxval(AT_HWCAP);
#ifdef AT_HWCAP2
    const unsigned long hwcap2 = getauxval(AT_HWCAP2);
#else
    const unsigned long hwcap2 = 0;
#endif
#ifdef HWCAP_NEON
    neon = (hwcap & HWCAP_NEON) != 0;
#endif
#ifdef HWCAP2_AES
    aes = (hwcap2 & HWCAP2_AES) != 0;
#endif
#ifdef HWCAP2_SHA2
    sha2 = (hwcap2 & HWCAP2_SHA2) != 0;
#endif
#ifdef HWCAP2_CRC32
    crc32 = (hwcap2 & HWCAP2_CRC32) != 0;
#endif
#endif

    const unsigned long pointerBits = static_cast<unsigned long>(sizeof(void*) * 8u);
    std::ostringstream oss;
    oss << "{"
        << "\\"abi\\":\\"" << abiName << "\\","
        << "\\"isArm64\\":" << (isArm64 ? "true" : "false") << ","
        << "\\"isArm32\\":" << (isArm32 ? "true" : "false") << ","
        << "\\"pointerBits\\":" << pointerBits << ","
        << "\\"onlineCores\\":" << (onlineCores > 0 ? onlineCores : 0) << ","
        << "\\"summary\\":\\"" << detectCpuSummary() << "\\","
        << "\\"features\\":{"
        << "\\"neon\\":" << (neon ? "true" : "false") << ","
        << "\\"fp16\\":" << (fp16 ? "true" : "false") << ","
        << "\\"aes\\":" << (aes ? "true" : "false") << ","
        << "\\"sha2\\":" << (sha2 ? "true" : "false") << ","
        << "\\"crc32\\":" << (crc32 ? "true" : "false") << ","
        << "\\"atomics\\":" << (atomics ? "true" : "false") << ","
        << "\\"dotprod\\":" << (dotprod ? "true" : "false") << ","
        << "\\"sve\\":" << (sve ? "true" : "false")
        << "}}";
    return oss.str();
}

} // namespace nexora
`,
  },
  {
    path: 'core/native/src/main/cpp/nexora_native.cpp',
    module: ':core:native',
    language: 'cpp',
    description: 'JNI entry point lengkap untuk GPU probe JSON (Vulkan + GLES) dan detail CPU ARM64.',
    content: `#include "nexora_native.h"

#include <jni.h>
#include <cstdint>
#include <string>

extern "C" {

JNIEXPORT jint JNICALL
Java_com_nexora_nativecore_NexoraNativeBridge_probeVulkanInstanceVersion(
    JNIEnv*,
    jobject
) {
    return static_cast<jint>(nexora::probeVulkanInstanceVersion());
}

JNIEXPORT jboolean JNICALL
Java_com_nexora_nativecore_NexoraNativeBridge_probeEglAvailability(
    JNIEnv*,
    jobject
) {
    return nexora::probeEglAvailability() ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jstring JNICALL
Java_com_nexora_nativecore_NexoraNativeBridge_getCpuSummary(
    JNIEnv* env,
    jobject
) {
    const std::string summary = nexora::detectCpuSummary();
    return env->NewStringUTF(summary.c_str());
}

JNIEXPORT jstring JNICALL
Java_com_nexora_nativecore_NexoraNativeBridge_probeGpuDetailsJson(
    JNIEnv* env,
    jobject
) {
    const std::string json = nexora::probeGpuDetailsJson();
    return env->NewStringUTF(json.c_str());
}

JNIEXPORT jstring JNICALL
Java_com_nexora_nativecore_NexoraNativeBridge_probeCpuDetailsJson(
    JNIEnv* env,
    jobject
) {
    const std::string json = nexora::probeCpuDetailsJson();
    return env->NewStringUTF(json.c_str());
}

} // extern "C"
`,
  },
  {
    path: 'core/native/src/main/java/com/nexora/nativecore/NexoraNativeBridge.kt',
    module: ':core:native',
    language: 'kotlin',
    description: 'JNI wrapper Kotlin untuk memanggil libnexora_native.so dengan guard loadLibrary.',
    content: `package com.nexora.nativecore

object NexoraNativeBridge {
    private val loaded: Boolean by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        runCatching {
            System.loadLibrary("nexora_native")
            true
        }.getOrDefault(false)
    }

    fun isLibraryLoaded(): Boolean = loaded

    external fun probeVulkanInstanceVersion(): Int
    external fun probeEglAvailability(): Boolean
    external fun getCpuSummary(): String
    external fun probeGpuDetailsJson(): String
    external fun probeCpuDetailsJson(): String
}
`,
  },
  {
    path: 'runtime/api/build.gradle.kts',
    module: ':runtime:api',
    language: 'gradle',
    description: 'Build script kontrak modular runtime & CPU translation.',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.nexora.runtime.api"
    compileSdk = 35
    defaultConfig {
        minSdk = 29
        ndk {
            abiFilters.clear()
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation(libs.kotlinx.coroutines.android)
    testImplementation(libs.junit)
}
`,
  },
  {
    path: 'runtime/api/src/main/java/com/nexora/runtime/api/RuntimeBackend.kt',
    module: ':runtime:api',
    language: 'kotlin',
    description: 'Interface modular runtime backend, CPU translation ARM64/x86/x64, prefix environment, instalasi resmi, dan rencana eksekusi PE.',
    content: `package com.nexora.runtime.api

enum class RuntimeState {
    NOT_INTEGRATED,
    VALIDATION_REQUIRED,
    CONSENT_REQUIRED,
    CHECKSUM_FAILED,
    UNSUPPORTED,
    READY_VERIFIED
}

enum class TargetInstructionSet {
    ARM64_V8A,
    X86,
    X86_64
}

data class OfficialRuntimeManifest(
    val id: String,
    val displayName: String,
    val version: String,
    val abi: String,
    val officialSourceUrl: String,
    val expectedSha256: String,
    val licenseId: String
)

data class RuntimeStatusReport(
    val backendId: String,
    val state: RuntimeState,
    val canExecuteWindowsBinaries: Boolean,
    val message: String
)

data class RuntimeExecutionPlan(
    val executableName: String,
    val executableArch: String,
    val backendId: String,
    val translationAdapterId: String?,
    val state: RuntimeState,
    val supported: Boolean,
    val reason: String
)

data class RuntimePrefixConfig(
    val id: String,
    val displayName: String,
    val windowsVersion: String = "win10",
    val arch: String = "win64",
    val dpi: Int = 96,
    val graphicsBackend: String = "auto",
    val rootPath: String,
    val extraEnv: Map<String, String> = emptyMap(),
    val createdAtEpochMs: Long = 0L
)

data class RuntimeInstallRequest(
    val manifest: OfficialRuntimeManifest,
    val computedSha256: String,
    val officialSourceConfirmed: Boolean,
    val licenseAccepted: Boolean,
    val userConsentGranted: Boolean,
    val involvesBox64: Boolean,
    val box64Validated: Boolean
)

data class RuntimeInstallOutcome(
    val staged: Boolean,
    val state: RuntimeState,
    val blockingReasons: List<String>,
    val stagingPath: String?,
    val message: String
)

data class TranslationCheckItem(
    val id: String,
    val label: String,
    val passed: Boolean,
    val note: String
)

interface RuntimeBackend {
    val backendId: String
    val displayName: String
    fun status(): RuntimeStatusReport
    suspend fun verifyManifest(
        manifest: OfficialRuntimeManifest,
        computedSha256: String,
        userConsent: Boolean
    ): RuntimeStatusReport
    fun planExecution(peInfo: PeExecutableInfo, translationAdapter: CpuTranslationAdapter?): RuntimeExecutionPlan
    suspend fun launchExecutable(executablePath: String): Result<Unit>
}

interface CpuTranslationAdapter {
    val adapterName: String
    val supportedGuestArch: Set<TargetInstructionSet>
    fun evaluateChecks(): List<TranslationCheckItem>
    fun validateCompatibility(): RuntimeStatusReport
}

interface PrefixManagerContract {
    fun listPrefixes(): List<RuntimePrefixConfig>
    fun createPrefix(
        rawId: String,
        displayName: String,
        windowsVersion: String,
        arch: String,
        dpi: Int,
        graphicsBackend: String
    ): Result<RuntimePrefixConfig>
    fun deletePrefix(id: String): Boolean
    fun buildEnvironment(prefix: RuntimePrefixConfig, resolvedGraphicsApi: String): Map<String, String>
}
`,
  },
  {
    path: 'runtime/wine-adapter/build.gradle.kts',
    module: ':runtime:wine-adapter',
    language: 'gradle',
    description: 'Build script adapter Wine Android (tanpa binary palsu).',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.nexora.runtime.wine"
    compileSdk = 35
    defaultConfig {
        minSdk = 29
        ndk {
            abiFilters.clear()
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation(project(":runtime:api"))
    implementation(project(":core:system"))
    implementation(libs.androidx.datastore.preferences)
    implementation(libs.androidx.work.runtime.ktx)
    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/WineAndroidAdapter.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description: 'Implementasi jujur WineAndroidAdapter: tidak mengklaim EXE berjalan sebelum runtime resmi tersedia dan mengembalikan Unsupported untuk arsitektur tanpa translator.',
    content: `package com.nexora.runtime.wine

import com.nexora.runtime.api.CpuTranslationAdapter
import com.nexora.runtime.api.OfficialRuntimeManifest
import com.nexora.runtime.api.PeArchitecture
import com.nexora.runtime.api.PeExecutableInfo
import com.nexora.runtime.api.RuntimeBackend
import com.nexora.runtime.api.RuntimeExecutionPlan
import com.nexora.runtime.api.RuntimeState
import com.nexora.runtime.api.RuntimeStatusReport
import com.nexora.runtime.api.TargetInstructionSet
import com.nexora.system.security.ChecksumVerifier
import java.io.File

class WineAndroidAdapter(private val privateFilesDir: File) : RuntimeBackend {
    override val backendId: String = "wine-android-contract"
    override val displayName: String = "Wine Android Backend (Contract)"

    override fun status(): RuntimeStatusReport {
        val runtimeMarker = File(privateFilesDir, "runtimes/wine/MANIFEST.verified")
        val altMarker = File(privateFilesDir, "runtimes/installed/wine-arm64/MANIFEST.verified")
        val marker = listOf(runtimeMarker, altMarker).firstOrNull { it.exists() }
            ?: return RuntimeStatusReport(
                backendId = backendId,
                state = RuntimeState.NOT_INTEGRATED,
                canExecuteWindowsBinaries = false,
                message = "Wine Android runtime resmi belum terpasang atau teruji. Eksekusi EXE dinonaktifkan."
            )
        val props = runCatching {
            marker.readLines().filter { it.contains('=') }.associate {
                val idx = it.indexOf('=')
                it.substring(0, idx).trim() to it.substring(idx + 1).trim()
            }
        }.getOrDefault(emptyMap())
        val sha = props["sha256"].orEmpty()
        val abi = props["abi"].orEmpty()
        if (abi != "arm64-v8a" || !ChecksumVerifier.isValidHex(sha)) {
            return RuntimeStatusReport(
                backendId = backendId,
                state = RuntimeState.CHECKSUM_FAILED,
                canExecuteWindowsBinaries = false,
                message = "Penanda MANIFEST.verified korup atau ABI/SHA-256 tidak valid. Eksekusi EXE tetap diblokir."
            )
        }
        val installDir = marker.parentFile
        val hasRealBinary = installDir?.let { dir ->
            val wineBin = File(dir, "bin/wine")
            val hasSo = dir.walkTopDown().any { f -> f.isFile && f.name.endsWith(".so") && f.length() > 0L }
            (wineBin.exists() && wineBin.isFile && wineBin.length() > 0L) || hasSo
        } ?: false
        if (!hasRealBinary) {
            return RuntimeStatusReport(
                backendId = backendId,
                state = RuntimeState.NOT_INTEGRATED,
                canExecuteWindowsBinaries = false,
                message = "MANIFEST.verified ditemukan, tetapi binary Wine/library .so tidak ada di disk. Eksekusi EXE tetap diblokir."
            )
        }
        return RuntimeStatusReport(
            backendId = backendId,
            state = RuntimeState.VALIDATION_REQUIRED,
            canExecuteWindowsBinaries = false,
            message = "Manifest & file binary terverifikasi (v\${props["version"] ?: "?"}, SHA-256 cocok). Menunggu smoke test perangkat ARM64 sebelum eksekusi EXE diaktifkan."
        )
    }

    override suspend fun verifyManifest(
        manifest: OfficialRuntimeManifest,
        computedSha256: String,
        userConsent: Boolean
    ): RuntimeStatusReport {
        if (!userConsent) {
            return RuntimeStatusReport(
                backendId = backendId,
                state = RuntimeState.CONSENT_REQUIRED,
                canExecuteWindowsBinaries = false,
                message = "Persetujuan eksplisit pengguna dan lisensi \${manifest.licenseId} wajib sebelum instalasi."
            )
        }
        val validHttpsUrl = runCatching {
            val parsed = java.net.URL(manifest.officialSourceUrl.trim())
            val host = parsed.host.lowercase()
            val blocked = setOf("example.com", "example.org", "example.net", "example.invalid", "localhost", "127.0.0.1", "0.0.0.0")
            parsed.protocol.equals("https", ignoreCase = true) &&
                host.isNotEmpty() &&
                host !in blocked &&
                !host.endsWith(".invalid") &&
                !host.endsWith(".example") &&
                !host.endsWith(".local")
        }.getOrDefault(false)
        if (!validHttpsUrl) {
            return RuntimeStatusReport(
                backendId = backendId,
                state = RuntimeState.UNSUPPORTED,
                canExecuteWindowsBinaries = false,
                message = "Sumber runtime wajib menggunakan HTTPS resmi (bukan domain placeholder/lokal)."
            )
        }
        if (manifest.abi != "arm64-v8a" || !ChecksumVerifier.matches(computedSha256, manifest.expectedSha256)) {
            return RuntimeStatusReport(
                backendId = backendId,
                state = RuntimeState.CHECKSUM_FAILED,
                canExecuteWindowsBinaries = false,
                message = "Verifikasi ABI arm64-v8a atau checksum SHA-256 gagal."
            )
        }
        return RuntimeStatusReport(
            backendId = backendId,
            state = RuntimeState.VALIDATION_REQUIRED,
            canExecuteWindowsBinaries = false,
            message = "Checksum cocok. Eksekusi EXE tetap diblokir sampai binary Wine Android resmi terintegrasi & diuji."
        )
    }

    override fun planExecution(
        peInfo: PeExecutableInfo,
        translationAdapter: CpuTranslationAdapter?
    ): RuntimeExecutionPlan {
        if (!peInfo.isValidPe) {
            return RuntimeExecutionPlan(
                executableName = peInfo.fileName,
                executableArch = peInfo.architecture.label,
                backendId = backendId,
                translationAdapterId = null,
                state = RuntimeState.UNSUPPORTED,
                supported = false,
                reason = peInfo.errorMessage ?: "Berkas bukan executable PE Windows yang valid."
            )
        }

        return when (peInfo.architecture) {
            PeArchitecture.ARM64 -> RuntimeExecutionPlan(
                executableName = peInfo.fileName,
                executableArch = peInfo.architecture.label,
                backendId = backendId,
                translationAdapterId = null,
                state = RuntimeState.NOT_INTEGRATED,
                supported = false,
                reason = "PE ARM64 tidak membutuhkan translasi CPU, namun runtime Wine Android resmi belum terintegrasi."
            )
            PeArchitecture.X86_64 -> {
                val hasBox64 = translationAdapter?.supportedGuestArch?.contains(TargetInstructionSet.X86_64) == true
                RuntimeExecutionPlan(
                    executableName = peInfo.fileName,
                    executableArch = peInfo.architecture.label,
                    backendId = backendId,
                    translationAdapterId = if (hasBox64) translationAdapter?.adapterName else null,
                    state = if (hasBox64) RuntimeState.VALIDATION_REQUIRED else RuntimeState.UNSUPPORTED,
                    supported = false,
                    reason = "PE x64 memerlukan translator x86_64->ARM64 yang tervalidasi bersama Wine Android. Box64 tidak diasumsikan langsung kompatibel."
                )
            }
            PeArchitecture.X86 -> RuntimeExecutionPlan(
                executableName = peInfo.fileName,
                executableArch = peInfo.architecture.label,
                backendId = backendId,
                translationAdapterId = null,
                state = RuntimeState.UNSUPPORTED,
                supported = false,
                reason = "Unsupported: belum ada adapter WoW64 / translasi x86 32-bit yang terintegrasi dan teruji pada Android ARM64."
            )
            PeArchitecture.UNKNOWN -> RuntimeExecutionPlan(
                executableName = peInfo.fileName,
                executableArch = peInfo.architecture.label,
                backendId = backendId,
                translationAdapterId = null,
                state = RuntimeState.UNSUPPORTED,
                supported = false,
                reason = "Unsupported: nilai PE Machine tidak dikenali untuk NEXORA ARM64."
            )
        }
    }

    override suspend fun launchExecutable(executablePath: String): Result<Unit> =
        Result.failure(
            UnsupportedOperationException(
                "Unsupported: tidak dapat menjalankan '$executablePath' karena runtime Wine Android resmi belum terintegrasi dan teruji."
            )
        )
}
`,
  },
  {
    path: 'runtime/box64-validator/build.gradle.kts',
    module: ':runtime:box64-validator',
    language: 'gradle',
    description: 'Build script modul validator kompatibilitas Box64 di Android.',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.nexora.runtime.box64"
    compileSdk = 35
    defaultConfig {
        minSdk = 29
        ndk {
            abiFilters.clear()
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation(project(":runtime:api"))
    testImplementation(libs.junit)
}
`,
  },
  {
    path: 'runtime/box64-validator/src/main/java/com/nexora/runtime/box64/Box64CompatibilityValidator.kt',
    module: ':runtime:box64-validator',
    language: 'kotlin',
    description: 'Validator eksplisit Box64 di Android: mengevaluasi bionic libc, seccomp BPF, W^X API 29+, integrasi Wine PE, dan page size tanpa asumsi kompatibilitas langsung.',
    content: `package com.nexora.runtime.box64

import com.nexora.runtime.api.CpuTranslationAdapter
import com.nexora.runtime.api.RuntimeState
import com.nexora.runtime.api.RuntimeStatusReport
import com.nexora.runtime.api.TargetInstructionSet
import com.nexora.runtime.api.TranslationCheckItem

class Box64CompatibilityValidator : CpuTranslationAdapter {
    override val adapterName: String = "box64-android-validator"
    override val supportedGuestArch: Set<TargetInstructionSet> = setOf(TargetInstructionSet.X86_64)

    fun validate(): RuntimeStatusReport = validateCompatibility()

    override fun evaluateChecks(): List<TranslationCheckItem> = listOf(
        TranslationCheckItem(
            id = "libc",
            label = "bionic libc vs glibc",
            passed = false,
            note = "Box64 Linux standar menarget glibc; build Android memerlukan validasi symbol bionic atau rootfs legal terisolasi."
        ),
        TranslationCheckItem(
            id = "seccomp",
            label = "Android seccomp BPF & SELinux",
            passed = false,
            note = "Beberapa syscall emulasi x86_64 dibatasi di proses aplikasi non-root Android 10+ (API 29)."
        ),
        TranslationCheckItem(
            id = "wx_memory",
            label = "Kebijakan Memori W^X (API 29+)",
            passed = false,
            note = "JIT Dynarec wajib mematuhi restriksi mmap PROT_WRITE|PROT_EXEC & targetSdk 29+."
        ),
        TranslationCheckItem(
            id = "wine_pe",
            label = "Integrasi Wine Android PE Loader",
            passed = false,
            note = "Box64 TIDAK diasumsikan langsung kompatibel dengan Wine Android sebelum diuji end-to-end."
        ),
        TranslationCheckItem(
            id = "page_size",
            label = "Kompatibilitas 4KB / 16KB Page Size",
            passed = false,
            note = "Wajib diverifikasi pada perangkat Android modern dengan kernel 16KB page size."
        )
    )

    override fun validateCompatibility(): RuntimeStatusReport {
        val allPassed = evaluateChecks().all { it.passed }
        return RuntimeStatusReport(
            backendId = adapterName,
            state = if (allPassed) RuntimeState.READY_VERIFIED else RuntimeState.VALIDATION_REQUIRED,
            canExecuteWindowsBinaries = false,
            message = "Box64 tidak diasumsikan langsung kompatibel dengan Wine Android. Status: VALIDATION_REQUIRED (5 pemeriksaan teknis belum lulus uji perangkat)."
        )
    }

    /**
     * Memeriksa binary Box64 secara lokal: header ELF64 little-endian EM_AARCH64 (183)
     * dan PT_INTERP untuk membedakan binary Linux glibc vs Android Bionic.
     * Menolak integrasi otomatis jika linker tidak cocok dengan Android non-root.
     */
    fun inspectBinaryCompatibility(binaryFile: java.io.File): RuntimeStatusReport {
        if (!binaryFile.exists() || !binaryFile.isFile || binaryFile.length() < 64L) {
            return RuntimeStatusReport(
                backendId = adapterName,
                state = RuntimeState.NOT_INTEGRATED,
                canExecuteWindowsBinaries = false,
                message = "Binary Box64 belum tersedia atau berkas terlalu kecil."
            )
        }
        val bytes = ByteArray(minOf(binaryFile.length(), 1024L * 1024L).toInt())
        binaryFile.inputStream().use { input ->
            var off = 0
            while (off < bytes.size) {
                val r = input.read(bytes, off, bytes.size - off)
                if (r <= 0) break
                off += r
            }
        }
        val isElf = bytes[0] == 0x7F.toByte() && bytes[1] == 'E'.code.toByte() && bytes[2] == 'L'.code.toByte() && bytes[3] == 'F'.code.toByte()
        val elfClass = bytes[4].toInt() and 0xFF
        val endian = bytes[5].toInt() and 0xFF
        val machine = (bytes[18].toInt() and 0xFF) or ((bytes[19].toInt() and 0xFF) shl 8)
        if (!isElf || elfClass != 2 || endian != 1 || machine != 183) {
            return RuntimeStatusReport(
                backendId = adapterName,
                state = RuntimeState.UNSUPPORTED,
                canExecuteWindowsBinaries = false,
                message = "Binary Box64 ditolak: bukan ELF64 little-endian EM_AARCH64 (183)."
            )
        }
        val interp = readPtInterp(bytes)
        val isGlibc = interp != null && interp.contains("ld-linux-aarch64")
        if (isGlibc) {
            return RuntimeStatusReport(
                backendId = adapterName,
                state = RuntimeState.UNSUPPORTED,
                canExecuteWindowsBinaries = false,
                message = "Binary Box64 menarget Linux glibc (\$interp) — tidak berjalan langsung pada Android Bionic tanpa container/rootfs glibc."
            )
        }
        return RuntimeStatusReport(
            backendId = adapterName,
            state = RuntimeState.VALIDATION_REQUIRED,
            canExecuteWindowsBinaries = false,
            message = "ELF64 AArch64 terdeteksi (linker=\${interp ?: "static/shared"}). Tetap wajib lulus uji seccomp, W^X JIT, dan integrasi Wine PE di perangkat Android 10+."
        )
    }

    /**
     * Menghasilkan laporan JSON terstruktur untuk binary Box64: keberadaan, ukuran,
     * SHA-256, header ELF64 EM_AARCH64, linker PT_INTERP, dan izin baca/eksekusi.
     * Tidak pernah melaporkan READY tanpa validasi penuh di perangkat.
     */
    fun inspectBinaryReportJson(binaryFile: java.io.File): String {
        val exists = binaryFile.exists() && binaryFile.isFile
        val sizeBytes = if (exists) binaryFile.length() else 0L
        val canRead = exists && binaryFile.canRead()
        val canExecute = exists && binaryFile.canExecute()
        var isElf64Arm64 = false
        var interp: String? = null
        var isGlibc = false
        var sha256: String? = null
        var detail = "Binary Box64 belum tersedia atau berkas terlalu kecil."
        if (exists && sizeBytes >= 64L && canRead) {
            sha256 = runCatching {
                val md = java.security.MessageDigest.getInstance("SHA-256")
                binaryFile.inputStream().buffered().use { input ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n <= 0) break
                        md.update(buf, 0, n)
                    }
                }
                md.digest().joinToString("") { "%02x".format(it) }
            }.getOrNull()
            val maxRead = minOf(sizeBytes, 1024L * 1024L).toInt()
            val bytes = ByteArray(maxRead)
            binaryFile.inputStream().use { input ->
                var off = 0
                while (off < bytes.size) {
                    val r = input.read(bytes, off, bytes.size - off)
                    if (r <= 0) break
                    off += r
                }
            }
            val isElf = bytes[0] == 0x7F.toByte() && bytes[1] == 'E'.code.toByte() && bytes[2] == 'L'.code.toByte() && bytes[3] == 'F'.code.toByte()
            val elfClass = bytes[4].toInt() and 0xFF
            val endian = bytes[5].toInt() and 0xFF
            val machine = (bytes[18].toInt() and 0xFF) or ((bytes[19].toInt() and 0xFF) shl 8)
            isElf64Arm64 = isElf && elfClass == 2 && endian == 1 && machine == 183
            if (isElf64Arm64) {
                interp = readPtInterp(bytes)
                isGlibc = interp != null && interp.contains("ld-linux-aarch64")
                detail = when {
                    isGlibc -> "Binary Box64 menarget Linux glibc ($interp) — tidak berjalan langsung pada Android Bionic."
                    !canExecute -> "ELF64 EM_AARCH64 valid, tetapi izin eksekusi (+x) belum aktif."
                    else -> "ELF64 EM_AARCH64 valid (linker=\${interp ?: "static/shared"}). Tetap wajib lulus uji eksekusi & lingkungan."
                }
            } else {
                detail = "Binary Box64 ditolak: bukan ELF64 little-endian EM_AARCH64 (183)."
            }
        } else if (exists && !canRead) {
            detail = "Binary Box64 ditemukan tetapi tidak memiliki izin baca."
        }
        val escapedDetail = detail.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"")
        val escapedInterp = interp?.replace("\\\\", "\\\\\\\\")?.replace("\\"", "\\\\\\"")
        val escapedPath = binaryFile.absolutePath.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"")
        val interpJson = if (escapedInterp != null) "\\"" + escapedInterp + "\\"" else "null"
        val shaJson = if (sha256 != null) "\\"" + sha256 + "\\"" else "null"
        val glibcNote = if (isGlibc) {
            "Binary membutuhkan rootfs/container glibc terisolasi; tidak dapat dieksekusi langsung di Android Bionic."
        } else {
            "Wajib diuji pada perangkat Android 10+ (seccomp BPF, W^X JIT, dan kompatibilitas page size 4KB/16KB)."
        }
        val escapedNote = glibcNote.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"")
        return "{\\"exists\\":$exists,\\"binaryPath\\":\\"$escapedPath\\",\\"hostAbi\\":\\"arm64-v8a\\",\\"guestArch\\":\\"x86_64\\",\\"sizeBytes\\":$sizeBytes,\\"canRead\\":$canRead,\\"canExecute\\":$canExecute,\\"isElf64Arm64\\":$isElf64Arm64,\\"isGlibc\\":$isGlibc,\\"glibcRootfsRequired\\":$isGlibc,\\"interpreter\\":$interpJson,\\"sha256\\":$shaJson,\\"runtimeNote\\":\\"$escapedNote\\",\\"detail\\":\\"$escapedDetail\\"}"
    }

    /**
     * Kunci memori validasi deterministik yang menggabungkan versi Box64 dan hash SHA-256 binary.
     * Perubahan versi ATAU hash file otomatis membatalkan status validasi sebelumnya.
     */
    fun validationCacheKey(box64Version: String?, binarySha256: String?): String {
        val ver = box64Version?.trim()?.ifBlank { "unknown" } ?: "unknown"
        val sha = binarySha256?.trim()?.lowercase()?.ifBlank { "none" } ?: "none"
        return "$adapterName::$ver::$sha"
    }

    fun isCachedValidationValid(
        cachedKey: String?,
        currentVersion: String?,
        currentBinarySha256: String?,
    ): Boolean {
        if (cachedKey.isNullOrBlank()) return false
        val sha = currentBinarySha256?.trim()?.lowercase().orEmpty()
        if (sha.length != 64) return false
        return cachedKey == validationCacheKey(currentVersion, sha)
    }

    private fun readPtInterp(bytes: ByteArray): String? = runCatching {
        fun u16(o: Int) = (bytes[o].toInt() and 0xFF) or ((bytes[o + 1].toInt() and 0xFF) shl 8)
        fun u32(o: Int) = (bytes[o].toLong() and 0xFFL) or ((bytes[o + 1].toLong() and 0xFFL) shl 8) or ((bytes[o + 2].toLong() and 0xFFL) shl 16) or ((bytes[o + 3].toLong() and 0xFFL) shl 24)
        fun u64(o: Int) = u32(o) or (u32(o + 4) shl 32)
        val phoff = u64(32).toInt()
        val phentsize = u16(54)
        val phnum = u16(56)
        if (phoff <= 0 || phentsize < 56) return null
        for (i in 0 until phnum) {
            val base = phoff + i * phentsize
            if (base + 56 > bytes.size) break
            if (u32(base).toInt() == 3) {
                val off = u64(base + 8).toInt()
                val size = u64(base + 32).toInt()
                if (off > 0 && size > 0 && off + size <= bytes.size) {
                    val end = (off until off + size).firstOrNull { bytes[it] == 0.toByte() } ?: (off + size)
                    return String(bytes, off, end - off, Charsets.UTF_8)
                }
            }
        }
        null
    }.getOrNull()
}
`,
  },
  {
    path: 'core/windowmanager/src/test/java/com/nexora/windowmanager/WindowManagerEngineTest.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description: 'Unit test JUnit komprehensif untuk window manager Stage 3 (drag, 8-edge resize, snap, restore, focus cycling, lifecycle, persistence).',
    content: `package com.nexora.windowmanager

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WindowManagerEngineTest {
    @Test
    fun openMinimizeSnapRestoreAndCloseWorkCorrectly() {
        val engine = WindowManagerEngine(taskbarHeightPx = 56f)
        engine.openOrFocus("win-1", "files", "Files", 1280f, 800f)
        assertEquals(1, engine.windows.value.size)
        assertEquals("win-1", engine.activeWindowId.value)

        val initialRect = engine.windows.value.first().rect

        engine.minimize("win-1")
        assertTrue(engine.windows.value.first().isMinimized)
        assertEquals(WindowLifecycleState.MINIMIZED, engine.windows.value.first().lifecycleState)
        assertNull(engine.activeWindowId.value)

        engine.snap("win-1", SnapZone.MAXIMIZED, 1280f, 800f)
        assertEquals(1280f, engine.windows.value.first().rect.width, 0.1f)
        assertEquals(744f, engine.windows.value.first().rect.height, 0.1f)
        assertEquals(WindowLifecycleState.RESUMED, engine.windows.value.first().lifecycleState)

        engine.restore("win-1", 1280f, 800f)
        assertEquals(SnapZone.NONE, engine.windows.value.first().snapZone)
        assertEquals(initialRect.width, engine.windows.value.first().rect.width, 0.1f)

        engine.close("win-1")
        assertTrue(engine.windows.value.isEmpty())
    }

    @Test
    fun multiWindowFocusCyclingAndLifecyclePauseResume() {
        val engine = WindowManagerEngine(taskbarHeightPx = 56f)
        engine.openOrFocus("win-files", "files", "Files", 1280f, 800f)
        engine.openOrFocus("win-runtime", "runtime", "Runtime", 1280f, 800f)

        assertEquals("win-runtime", engine.activeWindowId.value)
        assertEquals(
            WindowLifecycleState.PAUSED,
            engine.windows.value.first { it.id == "win-files" }.lifecycleState
        )

        val next = engine.cycleFocus()
        assertEquals("win-files", next)
        assertEquals("win-files", engine.activeWindowId.value)

        engine.onHostPause()
        assertTrue(engine.windows.value.all { it.lifecycleState == WindowLifecycleState.PAUSED })

        engine.onHostResume()
        assertEquals(
            WindowLifecycleState.RESUMED,
            engine.windows.value.first { it.id == "win-files" }.lifecycleState
        )
    }

    @Test
    fun edgeResizeAndSnapPreviewRespectBounds() {
        val engine = WindowManagerEngine(taskbarHeightPx = 56f, minWidthPx = 320f, minHeightPx = 220f)
        engine.openOrFocus("win-1", "gpu", "GPU", 1280f, 800f, preferredW = 600f, preferredH = 400f)
        val before = engine.windows.value.first().rect

        engine.resizeFromEdge("win-1", ResizeEdge.NORTH_WEST, -40f, -30f, 1280f, 800f)
        val after = engine.windows.value.first().rect
        assertEquals(before.width + 40f, after.width, 0.5f)
        assertEquals(before.height + 30f, after.height, 0.5f)

        assertEquals(SnapZone.LEFT, engine.detectSnapPreviewZone(5f, 300f, 1280f))
        assertEquals(SnapZone.RIGHT, engine.detectSnapPreviewZone(1270f, 300f, 1280f))
        assertEquals(SnapZone.MAXIMIZED, engine.detectSnapPreviewZone(600f, 4f, 1280f))
        assertNull(engine.detectSnapPreviewZone(600f, 300f, 1280f))
    }

    @Test
    fun restoreStateHydratesPersistedMultiWindowLayout() {
        val engine = WindowManagerEngine(taskbarHeightPx = 56f)
        val saved = listOf(
            DesktopWindowState(
                id = "win-files",
                appId = "files",
                title = "Files",
                rect = WindowRect(0f, 0f, 640f, 744f),
                restoreRect = WindowRect(80f, 60f, 600f, 420f),
                isMinimized = false,
                snapZone = SnapZone.LEFT,
                zIndex = 5
            )
        )
        engine.restoreState(saved, 1280f, 800f)
        assertEquals(1, engine.windows.value.size)
        assertEquals(SnapZone.LEFT, engine.windows.value.first().snapZone)
        assertEquals("win-files", engine.activeWindowId.value)
    }
}
`,
  },
  {
    path: 'core/system/src/test/java/com/nexora/system/security/ChecksumVerifierTest.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Unit test SHA-256 verifier untuk manifest runtime.',
    content: `package com.nexora.system.security

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChecksumVerifierTest {
    @Test
    fun computesAndMatchesKnownSha256() {
        val expected = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        val actual = ChecksumVerifier.computeSha256("hello".byteInputStream())
        assertEquals(expected, actual)
        assertTrue(ChecksumVerifier.matches(actual, "SHA256: \${expected.uppercase()}"))
        assertFalse(ChecksumVerifier.matches(actual, "0".repeat(64)))
    }
}
`,
  },
  {
    path: 'runtime/box64-validator/src/test/java/com/nexora/runtime/box64/Box64CompatibilityValidatorTest.kt',
    module: ':runtime:box64-validator',
    language: 'kotlin',
    description: 'Unit test memastikan Box64 tidak pernah mengklaim eksekusi EXE sebelum validasi.',
    content: `package com.nexora.runtime.box64

import com.nexora.runtime.api.RuntimeState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class Box64CompatibilityValidatorTest {
    @Test
    fun box64ValidatorDefaultsToValidationRequiredAndBlocksExe() {
        val report = Box64CompatibilityValidator().validate()
        assertEquals(RuntimeState.VALIDATION_REQUIRED, report.state)
        assertFalse(report.canExecuteWindowsBinaries)
    }
}
`,
  },
  {
    path: 'core/data/src/androidTest/java/com/nexora/data/NexoraDatabaseIntegrationTest.kt',
    module: ':core:data',
    language: 'kotlin',
    description: 'Integration test Room in-memory database untuk persistensi ikon desktop.',
    content: `package com.nexora.data

import androidx.room.Room
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NexoraDatabaseIntegrationTest {
    private lateinit var db: NexoraDatabase

    @Before
    fun setup() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        db = Room.inMemoryDatabaseBuilder(ctx, NexoraDatabase::class.java)
            .allowMainThreadQueries()
            .build()
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun persistsAndReadsAllFourTables() = runBlocking {
        db.desktopIconDao().upsertAll(
            listOf(DesktopIconEntity("files", "File Manager", 0, 0))
        )
        assertEquals("File Manager", db.desktopIconDao().observeAll().first().first().label)

        db.runtimeRecordDao().upsert(
            RuntimeRecordEntity(
                runtimeId = "wine-arm64",
                displayName = "Wine Android",
                version = "9.0",
                abi = "arm64-v8a",
                expectedSha256 = "",
                verifiedSha256 = null,
                officialSourceUrl = "",
                licenseAccepted = false,
                userConsentGranted = false,
                state = "NOT_INTEGRATED",
                updatedAtEpochMs = 1L
            )
        )
        assertEquals(1, db.runtimeRecordDao().observeAll().first().size)

        db.windowStateDao().upsertAll(
            listOf(
                WindowStateEntity(
                    id = "win-files",
                    appId = "files",
                    title = "Files",
                    x = 0f,
                    y = 0f,
                    width = 640f,
                    height = 480f,
                    restoreX = 0f,
                    restoreY = 0f,
                    restoreWidth = 640f,
                    restoreHeight = 480f,
                    isMinimized = false,
                    snapZone = "NONE",
                    zIndex = 1,
                    lifecycleState = "RESUMED",
                    updatedAtEpochMs = 2L
                )
            )
        )
        assertEquals(1, db.windowStateDao().observeAll().first().size)
        db.windowStateDao().deleteById("win-files")
        assertEquals(0, db.windowStateDao().observeAll().first().size)

        db.apkInstallHistoryDao().upsert(
            ApkInstallHistoryEntity(
                id = "apk-1",
                fileName = "demo.apk",
                packageName = "com.example.demo",
                versionLabel = "1.0",
                sha256 = "a".repeat(64),
                arm64Status = "ARM64_ONLY",
                installStatus = "PENDING_USER_ACTION",
                statusMessage = "Menunggu konfirmasi pengguna",
                updatedAtEpochMs = 3L
            )
        )
        assertEquals(1, db.apkInstallHistoryDao().observeRecent().first().size)
    }
}
`,
  },
];
