import type { Viewport } from 'next';
import type { StatusPageTheme } from '@watchrail/domain';

const canvasColors = { light: '#ffffff', dark: '#121212' };

export function themeViewport(theme: StatusPageTheme): Viewport {
  if (theme !== 'system') return { colorScheme: theme, themeColor: canvasColors[theme] };
  return {
    colorScheme: 'light dark',
    themeColor: [
      { media: '(prefers-color-scheme: light)', color: canvasColors.light },
      { media: '(prefers-color-scheme: dark)', color: canvasColors.dark },
    ],
  };
}
