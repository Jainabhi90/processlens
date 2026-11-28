let plugins = {};
try {
  require.resolve('@tailwindcss/postcss');
  plugins = { '@tailwindcss/postcss': {} };
} catch {
  // @tailwindcss/postcss not installed in this environment
}
const config = { plugins };
export default config;
