// Small line icons, 24x24.
const paths: Record<string, string> = {
  select: 'M5 3l14 8-6 2-3 6z',
  wall: 'M3 17h18M3 7h18M3 7v10M21 7v10M9 7v10M15 7v10',
  room: 'M4 4h16v16H4z M4 12h6',
  opening: 'M6 21V5a6 6 0 0112 0v16M3 21h18',
  skylight: 'M3 8h18M5 8l2 12h10l2-12M9 8l1 12M15 8l-1 12M6 14h12',
  floor: 'M3 20l4-8h14l-4 8zM8 12l-2 8M13 12l-2 8M17 12l-2 8',
  decor: 'M4 14h16M6 14v5M18 14v5M5 14c0-3 3-4 7-4s7 1 7 4',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3',
  plaque: 'M4 6h16v10H4zM8 10h8M8 13h5M12 16v4',
  home: 'M3 11l9-7 9 7M5 10v10h14V10',
  delete: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v6M14 11v6',
  copy: 'M14 4l6 6-9 9H5v-6zM12 6l6 6',
  cards: 'M4 6h12v10H4zM8 19h12V9',
  // house with a hammer
  build: 'M2 12l9-8 3.5 3.1M4 10.5V20h3M13 20h5v-5M15 6l5 5-2 2-5-5zM16 11l-8 8a.7.7 0 01-1-1l8-8',
  play: 'M7 4.5v15l12-7.5z',
};

export function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
