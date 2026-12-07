export const PAGE_W = 1240;
export const PAGE_H = 1754;
export const MARGIN = 68;
export const FOOTER_H = 44;
export const CONTENT_W = PAGE_W - MARGIN * 2;
export const CONTENT_BOTTOM = PAGE_H - MARGIN - FOOTER_H;
export const FIGURE_H = 460;

export function normalizeColumnWidths(weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let progress = 0;
  let previous = 0;
  return weights.map((weight) => {
    progress += weight;
    const boundary = Math.round((CONTENT_W - weights.length) * progress / total);
    const width = 1 + boundary - previous;
    previous = boundary;
    return width;
  });
}

export function wrapText(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  const fits = (line: string) => measure(line) <= maxWidth;

  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    let line = "";
    let space = "";
    for (const token of paragraph.match(/\s+|\S+/gu) ?? []) {
      if (/^\s/u.test(token)) {
        space = token;
        continue;
      }
      if (line && fits(line + space + token)) {
        line += space + token;
      } else {
        if (line) lines.push(line);
        line = "";
        if (fits(token)) {
          line = token;
        } else {
          for (const segment of token.match(/[^×,/]+[×,/]?|[×,/]/gu) ?? [token]) {
            if (line && fits(line + segment)) {
              line += segment;
            } else if (fits(segment)) {
              if (line) lines.push(line);
              line = segment;
            } else {
              for (const character of segment) {
                if (line && !fits(line + character)) {
                  lines.push(line);
                  line = "";
                }
                line += character;
              }
            }
          }
        }
      }
      space = "";
    }
    lines.push(line);
  }
  return lines;
}

export function containImage(width: number, height: number, frame: { x: number; y: number; width: number; height: number }) {
  const scale = Math.min(frame.width / width, frame.height / height);
  const drawnWidth = Math.min(frame.width, width * scale);
  const drawnHeight = Math.min(frame.height, height * scale);
  return {
    x: frame.x + (frame.width - drawnWidth) / 2,
    y: frame.y + (frame.height - drawnHeight) / 2,
    width: drawnWidth,
    height: drawnHeight,
  };
}

export function linesThatFit(y: number, padding: number, lineHeight: number): number {
  return Math.max(0, Math.floor((CONTENT_BOTTOM - y - 2 * padding) / lineHeight));
}
