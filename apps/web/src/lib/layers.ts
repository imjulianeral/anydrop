export interface Layer {
  contains: (target: Node) => boolean;
  traps?: boolean;
  escape?: boolean | (() => boolean);
}

function handlesEscape(layer: Layer) {
  return typeof layer.escape === "function"
    ? layer.escape()
    : layer.escape !== false;
}

const stack: Layer[] = [];
const escapeOwners = new WeakMap<Event, Layer | undefined>();
let listening = false;

function innermostEscapeLayer() {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    if (handlesEscape(stack[index])) {
      return stack[index];
    }
  }
}

function recordEscapeOwner(event: KeyboardEvent) {
  if (event.key === "Escape") {
    escapeOwners.set(event, innermostEscapeLayer());
  }
}

export function openLayer(layer: Layer) {
  if (!listening) {
    document.addEventListener("keydown", recordEscapeOwner, true);
    listening = true;
  }
  stack.push(layer);
  return () => {
    const index = stack.indexOf(layer);
    if (index !== -1) {
      stack.splice(index, 1);
    }
  };
}

export function ownsEscape(layer: Layer, event: KeyboardEvent) {
  if (event.defaultPrevented) {
    return false;
  }
  const owner = escapeOwners.has(event)
    ? escapeOwners.get(event)
    : innermostEscapeLayer();
  return owner === layer;
}

export function inLayerAbove(layer: Layer, target: Node) {
  const index = stack.indexOf(layer);
  return stack.slice(index + 1).some((above) => above.contains(target));
}

export function trapAbove(layer: Layer) {
  const index = stack.indexOf(layer);
  return stack.slice(index + 1).some((above) => above.traps);
}

export function inOtherLayer(
  layer: Layer,
  target: Node,
  { traps = true } = {}
) {
  return stack.some(
    (other) =>
      other !== layer && (traps || !other.traps) && other.contains(target)
  );
}
