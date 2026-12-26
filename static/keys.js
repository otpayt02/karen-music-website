// The focus trap is the single path for physical and on-screen chart commands.
(() => {
  const bar = document.querySelector("#beat-keys");
  const toggle = document.querySelector("#keys-open");
  const names = { Space: " ", Left: "ArrowLeft", Right: "ArrowRight", Up: "ArrowUp", Down: "ArrowDown" };
  toggle.onclick = () => {
    bar.hidden = !bar.hidden;
    toggle.setAttribute("aria-expanded", String(!bar.hidden));
  };
  for (const label of "Enter A B C D E F G M 7 Space Tab Left Right Up Down Backspace Delete Escape T 8 9 / . X O R S , L Ctrl+Z Ctrl+Y Ctrl+Space Ctrl+Tab Ctrl+1 Ctrl+2 Ctrl+3 Ctrl+4 Ctrl+5 Ctrl+6 Ctrl+S Ctrl+A Ctrl+P ?".split(
    " ",
  )) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => {
      const key = label.split("+").pop();
      const input = document.querySelector("#focus-trap");
      input.focus({ preventScroll: true });
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: names[key] || (key.length === 1 ? key.toLowerCase() : key),
          code: key,
          ctrlKey: label.startsWith("Ctrl"),
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    bar.append(b);
  }
})();
