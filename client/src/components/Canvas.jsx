import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";

// Lazy-loaded wrapper so the big Excalidraw bundle is only fetched on the whiteboard page.
export default function Canvas({ initial, onChange, theme }) {
  return <Excalidraw initialData={initial} theme={theme} onChange={onChange} />;
}
