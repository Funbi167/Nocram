// Tailwind theme config — must load right after the Tailwind CDN script
// and before script.js / before the page's classes are scanned.
tailwind.config = {
  theme: {
    extend: {
      colors: {
        paper: '#FAFBFE',      // near-white base, slight blue cast
        skytint: '#EEF3FC',    // soft tinted panel / input fill
        sky: '#5B9BF0',        // primary soft sky blue
        skylt: '#7FB1F5',      // lighter blue for hovers on dark fills
        skydeep: '#2F6FD6',    // deeper blue for hover/active + contrast text
        slate: '#5C6B85',      // muted blue-gray, secondary text
        ink: '#0F1C33',        // dark blue-slate, primary text on white
        ember: '#FFB341',      // streak/flame accent — stays warm on purpose
        embersoft: '#FFD9A0',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        body: ['"Inter"', 'sans-serif'],
      },
    },
  },
};
