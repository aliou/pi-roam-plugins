import type { RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { PlaceTree } from "./place-tree.tsx";

export function OtherPlaces({
  rows,
  model,
}: {
  readonly rows: readonly RailRow[];
  readonly model: RailModel;
}) {
  return rows.map((row) => (
    <OtherPlace key={row.workspace} model={model} row={row} />
  ));
}

function OtherPlace({
  row,
  model,
}: {
  readonly row: RailRow;
  readonly model: RailModel;
}) {
  const own = model.source.useFacts(
    model.holdsOwn(row) ? row.workspace : undefined,
  );
  if (own.kind === "loading" && model.holdsOwn(row)) return null;
  const facts = own.kind === "ready" ? own.value : undefined;
  if (model.opensIn(row, facts) !== undefined) return null;
  return <PlaceTree model={model} rows={[row]} />;
}
