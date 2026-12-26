import type { DisplayRecord } from './wire';

type Begin = Extract<DisplayRecord, { type: 'begin' }>;
type Tile = Extract<DisplayRecord, { type: 'tile' }>;
type Cursor = Extract<DisplayRecord, { type: 'cursor' }>;

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Desktop canvas unavailable');
  return ctx;
}

/** DesktopWire has validated geometry, exact tile coverage and the delta base. */
export class DesktopScreen {
  #frame = document.createElement('canvas');
  #pointer = document.createElement('canvas');
  #pointerX = 0;
  #pointerY = 0;
  #cursorVisible = false;
  #begin?: Begin;
  #tiles: { x: number; y: number; image: ImageData | ImageBitmap }[] = [];
  #ready = false;

  begin(record: Begin): void {
    this.#discardTiles();
    this.#begin = record;
    if (record.full) this.#cursorVisible = false;
  }

  async tile({ x, y, width, height, encoding, pixels }: Tile): Promise<void> {
    const begin = this.#begin;
    if (!begin) throw new Error('Missing desktop frame');
    if (encoding === 'png') {
      const image = await createImageBitmap(new Blob([pixels.slice()], { type: 'image/png' }),
        { colorSpaceConversion: 'none' });
      // A disconnect can release the frame while the browser is decoding it.
      if (this.#begin === begin) this.#tiles.push({ x, y, image });
      else image.close();
      return;
    }
    const image = new ImageData(width, height);
    for (let src = 0, dest = 0; src < pixels.length; src += 3, dest += 4) {
      image.data[dest] = pixels[src];
      image.data[dest + 1] = pixels[src + 1];
      image.data[dest + 2] = pixels[src + 2];
      image.data[dest + 3] = 255;
    }
    this.#tiles.push({ x, y, image });
  }

  end(): void {
    const frame = this.#begin;
    if (!frame) throw new Error('Missing desktop frame');
    if (frame.full) {
      this.#frame.width = frame.width;
      this.#frame.height = frame.height;
    }
    const ctx = context(this.#frame);
    for (const { x, y, image } of this.#tiles) {
      if (image instanceof ImageData) ctx.putImageData(image, x, y);
      else ctx.drawImage(image, x, y);
    }
    this.#ready = true;
    this.#discardTiles();
  }

  cursor({ x, y, hotX, hotY, width, height, rgba }: Cursor): void {
    this.#pointerX = x - hotX;
    this.#pointerY = y - hotY;
    if (width && height) {
      this.#pointer.width = width;
      this.#pointer.height = height;
      const image = new ImageData(width, height);
      image.data.set(rgba);
      context(this.#pointer).putImageData(image, 0, 0);
      this.#cursorVisible = true;
    }
  }

  /** The cursor is composited only onto the visible copy, never onto a delta base. */
  paint(canvas: HTMLCanvasElement): boolean {
    if (!this.#ready) return false;
    if (canvas.width !== this.#frame.width) canvas.width = this.#frame.width;
    if (canvas.height !== this.#frame.height) canvas.height = this.#frame.height;
    const ctx = context(canvas);
    ctx.drawImage(this.#frame, 0, 0);
    if (this.#cursorVisible) ctx.drawImage(this.#pointer, this.#pointerX, this.#pointerY);
    return true;
  }

  #discardTiles(): void {
    for (const { image } of this.#tiles) {
      if (!(image instanceof ImageData)) image.close();
    }
    this.#tiles.length = 0;
    this.#begin = undefined;
  }

  clear(): void {
    this.#discardTiles();
    this.#ready = false;
    this.#cursorVisible = false;
    this.#frame.width = this.#pointer.width = 0;
  }
}
