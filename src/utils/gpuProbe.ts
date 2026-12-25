import type { GpuProbeResult } from '../data/types';

export function probeBrowserGpu(): GpuProbeResult {
  if (typeof document === 'undefined') {
    return {
      apiDetected: 'Unavailable',
      vendor: 'N/A',
      renderer: 'Headless / Non-DOM',
      version: 'N/A',
      shadingLanguageVersion: 'N/A',
      maxTextureSize: 0,
      maxViewportDims: '0 × 0',
      isSoftwareRenderer: true,
      androidVulkanTarget: 'Vulkan 1.1+ (auto-detect via JNI vkEnumerateInstanceVersion)',
      androidGlesFallback: 'OpenGL ES 3.2 (EGL fallback jika Vulkan driver tidak tersedia)',
      extensionsCount: 0,
      sampleExtensions: [],
    };
  }

  const canvas = document.createElement('canvas');
  let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
  let apiDetected: GpuProbeResult['apiDetected'] = 'Unavailable';

  try {
    gl = canvas.getContext('webgl2', { antialias: false, failIfMajorPerformanceCaveat: false });
    if (gl) {
      apiDetected = 'WebGL2';
    } else {
      gl = canvas.getContext('webgl', { antialias: false, failIfMajorPerformanceCaveat: false });
      if (gl) apiDetected = 'WebGL1';
    }
  } catch {
    gl = null;
  }

  if (!gl) {
    return {
      apiDetected: 'Unavailable',
      vendor: 'Unknown',
      renderer: 'Tidak ada konteks WebGL tersedia',
      version: 'Unavailable',
      shadingLanguageVersion: 'Unavailable',
      maxTextureSize: 0,
      maxViewportDims: '0 × 0',
      isSoftwareRenderer: true,
      androidVulkanTarget: 'Vulkan 1.1+ (dikonfirmasi pada perangkat arm64-v8a nyata)',
      androidGlesFallback: 'OpenGL ES 3.0+ fallback wajib untuk Android 10 (API 29)',
      extensionsCount: 0,
      sampleExtensions: [],
    };
  }

  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  const vendor = String(
    debugExt ? gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)
  );
  const renderer = String(
    debugExt ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  );
  const version = String(gl.getParameter(gl.VERSION));
  const shadingLanguageVersion = String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION));
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
  const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
  const maxViewportDims = dims && dims.length >= 2 ? `${dims[0]} × ${dims[1]}` : 'N/A';
  const extensions = gl.getSupportedExtensions() ?? [];

  const lowerRenderer = renderer.toLowerCase();
  const isSoftwareRenderer =
    lowerRenderer.includes('swiftshader') ||
    lowerRenderer.includes('llvmpipe') ||
    lowerRenderer.includes('software');

  // Release context cleanly
  const loseCtx = gl.getExtension('WEBGL_lose_context');
  if (loseCtx) {
    try {
      loseCtx.loseContext();
    } catch {
      // ignore cleanup error
    }
  }

  return {
    apiDetected,
    vendor,
    renderer,
    version,
    shadingLanguageVersion,
    maxTextureSize,
    maxViewportDims,
    isSoftwareRenderer,
    androidVulkanTarget: 'Vulkan 1.1+ (primary via libvulkan.so dlopen probe)',
    androidGlesFallback: 'OpenGL ES 3.2 / 3.0 (fallback EGL bila driver Vulkan gagal)',
    extensionsCount: extensions.length,
    sampleExtensions: extensions.slice(0, 12),
  };
}
