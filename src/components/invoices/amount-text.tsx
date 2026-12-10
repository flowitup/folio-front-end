/**
 * A sentence that holds amounts ("… · 1 861,20 €"): each amount is set in the
 * figures' face (`.num`), where the thin space between thousands shows. In the
 * text face that space is too narrow to see: "1861,20 €".
 */
const AMOUNT = /([−-]?\d[\d\u202f\u00a0 ]*,\d{2}\u00a0€)/;

export function AmountText({ children }: { children: string }) {
  return (
    <>
      {children.split(AMOUNT).map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="num whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        )
      )}
    </>
  );
}
