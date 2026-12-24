/**
 * A text that wraps keeps the full width of its line, even when each of its lines is shorter.
 * Narrows every wrapped element to its longest line, so that its neighbours on the row get the room left.
 * Call it again whenever the width available to the elements changes.
 */
export function shrinkToLongestLine(elements: Iterable<HTMLElement>): void {
  const all = [...elements];
  // Forget the widths set last time, then read every measure before writing any.
  for (const element of all) element.style.width = "";
  const widths = all.map((element) => {
    const box = element.getBoundingClientRect();
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    const longestLine = Math.max(0, ...Array.from(range.getClientRects(), (line) => line.right - box.left));
    return longestLine < box.width - 0.5 ? Math.ceil(longestLine) : null;
  });
  all.forEach((element, index) => {
    const width = widths[index];
    if (width !== null) element.style.width = `${width}px`;
  });
}
