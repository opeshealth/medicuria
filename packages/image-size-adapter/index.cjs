"use strict";
// Metro 0.83 calls require("image-size")(bufferOrPath) synchronously. image-size 2 only accepts bytes and exports an object.
const fs = require("node:fs");
const { imageSize } = require("image-size-2");

module.exports = function getImageSize(input) {
  return imageSize(typeof input === "string" ? fs.readFileSync(input) : input);
};
