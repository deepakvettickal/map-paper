/** Sets --fill on a range input so CSS can colour the track up to the thumb. */
export function fill(value: number, min: number, max: number) {
  return { "--fill": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties;
}
