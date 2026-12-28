import * as THREE from 'three';

export function loadFrontSpriteTexture(url, cropLeft = 0, cropWidth = 1 / 3) {
  const texture = new THREE.Texture();
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const sx = img.width * cropLeft;
    const sw = img.width * cropWidth;
    const sh = img.height;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = Math.round((sh / sw) * 256);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, 0, sw, sh, 0, 0, canvas.width, canvas.height);

    // Pure black background ko transparent banao
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = frame.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] < 18 && d[i + 1] < 18 && d[i + 2] < 18) {
        d[i + 3] = 0;
      }
    }
    ctx.putImageData(frame, 0, 0);

    texture.image = canvas;
    texture.needsUpdate = true;
  };
  img.src = url;
  return texture;
}
