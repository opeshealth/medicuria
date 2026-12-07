/* Reuses the repository-pinned Next webpack distribution; no new bundler. */
const path = require("node:path");
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const webpack = require("next/dist/compiled/webpack/webpack").webpack;
const root = __dirname;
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
  fs.writeFileSync(path.join(output, "assets/styles.css"), styles.map(filePath => fs.readFileSync(filePath, "utf8")).join("\n"));
  process.stdout.write(stats.toString({all: false, assets: true}) + "\n");
});
