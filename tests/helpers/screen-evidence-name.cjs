/** Turns a screen code in a screenshot's file name into the screen's readable name. Used by the browser tests when they save evidence. */
const { screen_register } = require("../../registers/canonical-screens.json");
const filenames = new Map(screen_register.map(screen => [screen.id, screen.slug.replaceAll("/", "-")]));

// Keep the screen ID in assertion data while naming the saved file for its workstation.
function screenEvidenceName(filename) {
  return filename.replace(/(?:M\d{2}(?:-P\d{2})?|G)-S\d{2}/g, id => {
    const name = filenames.get(id);
    if (!name) throw new Error("Unknown screen in evidence filename: " + id);
    return name;
  });
}

module.exports = { screenEvidenceName };
