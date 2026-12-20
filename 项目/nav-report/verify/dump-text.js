const slides = presentation.getSlides();
const out = [];
slides.forEach((s, i) => {
  const texts = [];
  s.getElements().forEach((el) => {
    let t = null;
    try {
      const rt = el.getText && el.getText() ? el.getText().getRichText() : null;
      t = rt ? rt.copy().toPlainText() : null;
    } catch (e) {
      t = null;
    }
    if (t && t.trim()) texts.push(t.replace(/\r/g, " | ").replace(/\n/g, " ").trim());
  });
  out.push({ page: i + 1, id: s.getId(), count: texts.length, texts });
});
return JSON.stringify(out, null, 1);
