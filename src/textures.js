// Loads the models' textures at a size the device can hold.
//
// The Quaternius kits ship 4096 px and 2048 px textures: decoded, they come to about 2 GB, more than
// a phone browser allows a page, so phones crashed near the end of loading. This loader shrinks each
// image as soon as it is decoded (to 1024 px on phones and 2048 px elsewhere), decodes only a few at a
// time so the full-size originals never pile up, and decodes an image that several models share
// (the outfits and their parts use the same files) only once.
//
// It stands in for GLTFLoader's own texture loader (see cappedTexturesPlugin) and keeps its contract:
// isImageBitmapLoader, so GLTFLoader wraps what it returns in a Texture with flipY off.

const IS_MOBILE = typeof navigator !== 'undefined' && (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) // iPadOS reports a Mac
    || (navigator.deviceMemory !== undefined && navigator.deviceMemory <= 4)
);

/** The largest width or height a texture keeps. */
export const MAX_TEXTURE_SIZE = IS_MOBILE ? 1024 : 2048;

const MAX_DECODES = 2; // full-size images being decoded at once

// WebKit before 17 has createImageBitmap bugs (GLTFLoader avoids it there too), so decode with an <img>.
// Every iOS browser is WebKit, and Chrome or Firefox on iOS carry no Safari "Version/", so on iOS
// the OS version is the WebKit version. A Safari-style agent with no readable version counts as old.
export function oldWebKit(ua) {
    const ios = ua.match(/(?:iPhone|iPad|iPod).*? OS (\d+)_/);
    if (ios) return Number(ios[1]) < 17;
    if (!/^((?!chrome|chromium|android|edg).)*safari/i.test(ua)) return false;
    const version = ua.match(/Version\/(\d+)/);
    return !version || Number(version[1]) < 17;
}
const OLD_WEBKIT = typeof navigator !== 'undefined' && oldWebKit(navigator.userAgent ?? '');
const USE_BITMAPS = typeof createImageBitmap === 'function' && !OLD_WEBKIT;

/** The size an image of width x height is shrunk to (unchanged if it already fits). */
export function cappedSize(width, height, max = MAX_TEXTURE_SIZE) {
    const scale = Math.min(1, max / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

let active = 0;
const waiting = [];
async function limited(task) {
    // A finishing task hands its slot straight to the next one waiting, so nothing can slip in between.
    if (active < MAX_DECODES) active++;
    else await new Promise((resolve) => waiting.push(resolve));
    try {
        return await task();
    } finally {
        const next = waiting.shift();
        if (next) next();
        else active--;
    }
}

/** For tests: runs task under the decode limit. */
export const withDecodeSlot = limited;
export { MAX_DECODES };

async function decode(blob) {
    if (USE_BITMAPS) return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const url = URL.createObjectURL(blob);
    try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
    } finally {
        URL.revokeObjectURL(url);
    }
}

function makeCanvas(width, height) {
    if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

async function shrink(image) {
    const { width, height } = cappedSize(image.width, image.height);
    if (width === image.width && height === image.height) return image;
    const canvas = makeCanvas(width, height);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    image.close?.(); // free the full-size original now
    if (!USE_BITMAPS) return canvas;
    const small = await createImageBitmap(canvas, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    canvas.width = canvas.height = 0; // release the canvas's own copy
    return small;
}

const cache = new Map(); // url -> Promise<image>, for images that are files (not embedded in a .glb)

export class CappedTextureLoader {
    constructor() {
        this.isImageBitmapLoader = true;
        this.requestHeader = {};
        this.crossOrigin = 'anonymous';
    }

    setCrossOrigin(value) {
        this.crossOrigin = value;
        return this;
    }

    setRequestHeader(value) {
        this.requestHeader = value;
        return this;
    }

    setOptions() {
        return this;
    }

    load(url, onLoad, onProgress, onError) {
        const embedded = url.startsWith('blob:') || url.startsWith('data:');
        let promise = embedded ? null : cache.get(url);
        if (!promise) {
            promise = limited(async () => {
                const response = await fetch(url, { headers: this.requestHeader, credentials: this.crossOrigin === 'use-credentials' ? 'include' : 'same-origin' });
                if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
                return shrink(await decode(await response.blob()));
            });
            if (!embedded) {
                cache.set(url, promise);
                promise.catch(() => cache.delete(url)); // a later model can retry
            }
        }
        promise.then(onLoad, (error) => (onError ? onError(error) : console.error(error)));
    }
}

/** A GLTFLoader plugin that swaps in CappedTextureLoader: gltfLoader.register(cappedTexturesPlugin). */
export function cappedTexturesPlugin(parser) {
    if (typeof document !== 'undefined') parser.textureLoader = new CappedTextureLoader();
    return { name: 'CAPPED_TEXTURES' };
}
