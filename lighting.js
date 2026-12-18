/* Linear scene radiance for the airframe; the larger sky photograph stays sharp at the horizon. */
(() => {
  'use strict';
  window.SkyRadiance = function (T, source) {
    if (!source?.radiance) return null;
    const bytes = atob(source.radiance);
    const data = new Uint16Array(source.width * source.height * 4);
    const half = T.DataUtils.toHalfFloat;
    const one = half(1);
    for (let y = 0; y < source.height; y++) {
      let dst = (source.height - 1 - y) * source.width * 4;
      let src = y * source.width * 4;
      for (let x = 0; x < source.width; x++, src += 4, dst += 4) {
        const exponent = bytes.charCodeAt(src + 3);
        const scale = exponent ? 2 ** (exponent - 136) : 0;
        data[dst] = half(bytes.charCodeAt(src) * scale);
        data[dst + 1] = half(bytes.charCodeAt(src + 1) * scale);
        data[dst + 2] = half(bytes.charCodeAt(src + 2) * scale);
        data[dst + 3] = one;
      }
    }
    const texture = new T.DataTexture(data, source.width, source.height, T.RGBAFormat, T.HalfFloatType);
    texture.mapping = T.EquirectangularReflectionMapping;
    texture.colorSpace = T.LinearSRGBColorSpace;
    texture.minFilter = texture.magFilter = T.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
})();
