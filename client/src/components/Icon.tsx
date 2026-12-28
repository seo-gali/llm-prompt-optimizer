const paths = {
  add: 'M12 5v14M5 12h14',
  menu: 'M4 6h16M4 12h16M4 18h16',
  terminal: 'm5 6 6 6-6 6m9 0h5',
  refresh: 'M20 4v6h-6m6 0a8.3 8.3 0 1 0-.8 6',
  run: 'M6 4v16l13-8Z',
  reply: 'M4 4h16v13H9l-5 4V4Zm4 5h8M8 13h5',
  copy: 'M9 9h11v12H9zM5 15H3V3h12v2',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  check: 'm5 12 4 4L19 6',
  edit: 'M13 6 5 14l-1 6 6-1 11-11-5-5-3 3Zm0 0 5 5',
  up: 'M12 20V4m-6 6 6-6 6 6',
};

export default function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
