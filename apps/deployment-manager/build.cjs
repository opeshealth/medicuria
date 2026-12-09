/* Reuses the repository-pinned Next webpack distribution; no new bundler. */
const path = require("node:path");
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const webpack = require("next/dist/compiled/webpack/webpack").webpack;
const root = __dirname;
/* One design system (audit DM-02): the page colours are the shared ux-core tokens, written as CSS variables at build time
 * under the same names the web application uses (--link, --action, --on-action, --control-border, --neutral-bg ...).
 * A token that is missing stops the build rather than falling back to a local colour. */
const TOKEN_VARIABLES = {
  canvas: "canvas", surface: "surface", subtle: "surfaceSubtle", navy: "navy", link: "link", action: "primary",
  "action-hover": "primaryHover", "on-action": "surface", text: "textPrimary", secondary: "textSecondary",
  border: "borderDecorative", "control-border": "borderControl", selected: "selectedBackground", "selected-fg": "selectedForeground",
  "nav-selected": "navSelected", "success-bg": "successBackground", "success-fg": "successForeground",
  "warning-bg": "warningBackground", "warning-fg": "warningForeground", "danger-bg": "dangerBackground",
  "danger-fg": "dangerForeground", "neutral-bg": "neutralBackground", focus: "focus"
};
function tokenCss() {
  const source = fs.readFileSync(path.join(root, "../../packages/ux-core/src/tokens.ts"), "utf8");
  const block = /export const colors = Object\.freeze\(\{([\s\S]*?)\}\);/.exec(source);
  if (!block) throw new Error("ux-core colour tokens not found");
  const values = Object.fromEntries([...block[1].matchAll(/(\w+):\s*'(#[0-9A-Fa-f]{6})'/g)].map(m => [m[1], m[2]]));
  const lines = Object.entries(TOKEN_VARIABLES).map(([name, token]) => {
    if (!values[token]) throw new Error("ux-core colour token missing: " + token);
    return "--" + name + ":" + values[token];
  });
  return ":root{" + lines.join(";") + "}";
}
execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "--project", path.join(root, "tsconfig.json")], {stdio: "inherit"});
const output = path.join(root, "dist");
fs.mkdirSync(path.join(output, "assets"), {recursive: true});
webpack({
  mode: "production",
  entry: path.join(root, "src/main.tsx"),
  output: {path: path.join(output, "assets"), filename: "app.js"},
  module: {rules: [{test: /\.tsx?$/, use: path.join(root, "typescript-loader.cjs")}]},
  resolve: {extensions: [".tsx", ".ts", ".js"]},
  optimization: {minimize: false},
  devtool: false,
  performance: {hints: false}
}, (error, stats) => {
  if (error || stats.hasErrors()) {
    process.stderr.write(String(error || stats.toString({all: false, errors: true})) + "\n");
    process.exitCode = 1;
    return;
  }
  fs.copyFileSync(path.join(root, "index.html"), path.join(output, "index.html"));
  const interDir = path.join(root, "../web/public/fonts/inter");
  if (fs.existsSync(interDir)) {
    fs.cpSync(interDir, path.join(output, "assets/fonts/inter"), {recursive: true});
  }
  const styles = ["../../packages/ux-core/src/action-colors.css", "src/styles.css"]
    .map(file => path.join(root, file))
    .filter(filePath => fs.existsSync(filePath));
  fs.writeFileSync(path.join(output, "assets/styles.css"), [tokenCss(), ...styles.map(filePath => fs.readFileSync(filePath, "utf8"))].join("\n"));
  process.stdout.write(stats.toString({all: false, assets: true}) + "\n");
});
