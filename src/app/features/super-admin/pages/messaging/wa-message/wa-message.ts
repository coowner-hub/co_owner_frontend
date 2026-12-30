import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';

/** One run of text in a WhatsApp message, with its formatting. */
export interface WaSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  mono?: boolean;
  /** A {{n}} placeholder: `text` is its example value, or "{{n}}" when there is none. */
  variable?: number;
  /** A placeholder with no example value yet. */
  empty?: boolean;
}

const TOKEN = /(\{\{\s*\d+\s*\}\}|```[^`]+```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;

/**
 * Splits WhatsApp text into runs: `*bold*`, `_italic_`, `~strike~`, ```mono``` and {{n}}
 * placeholders (filled from `values`). Rendered as plain text nodes, never as HTML.
 */
export function waSegments(
  text: string | null | undefined,
  values: readonly string[] = [],
): WaSegment[] {
  const segments: WaSegment[] = [];
  let last = 0;
  for (const match of (text ?? '').matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ text: text!.slice(last, index) });
    const token = match[0];
    const variable = /^\{\{\s*(\d+)\s*\}\}$/.exec(token);
    if (variable) {
      const n = Number(variable[1]);
      const value = values[n - 1]?.trim();
      segments.push({ text: value || '{' + '{' + n + '}' + '}', variable: n, empty: !value });
    } else if (token.startsWith('```')) {
      segments.push({ text: token.slice(3, -3), mono: true });
    } else {
      // Formatting may wrap variables ("*{{2}}*"), so read the inside too and mark every run.
      const style = { bold: token[0] === '*', italic: token[0] === '_', strike: token[0] === '~' };
      for (const inner of waSegments(token.slice(1, -1), values)) {
        segments.push({
          ...inner,
          bold: inner.bold || style.bold,
          italic: inner.italic || style.italic,
          strike: inner.strike || style.strike,
        });
      }
    }
    last = index + token.length;
  }
  if (last < (text ?? '').length) segments.push({ text: text!.slice(last) });
  return segments;
}

/**
 * A WhatsApp template as the customer sees it: chat wallpaper, a received bubble with header,
 * body and footer, and the time. With `phone`, it sits in a phone frame with the chat's top bar.
 */
@Component({
  selector: 'app-wa-message',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './wa-message.html',
  styleUrl: './wa-message.css',
})
export class WaMessage {
  readonly header = input<string | null | undefined>('');
  readonly body = input<string | null | undefined>('');
  readonly footer = input<string | null | undefined>('');
  /** Example values for {{1}}, {{2}} … */
  readonly values = input<readonly string[]>([]);
  readonly phone = input(false);
  readonly sender = input('Koowner');
  readonly time = input('11:42 am');

  readonly headerSegments = computed(() => waSegments(this.header(), this.values()));
  readonly bodySegments = computed(() => waSegments(this.body(), this.values()));
  readonly isEmpty = computed(() => !this.header()?.trim() && !this.body()?.trim());
}
