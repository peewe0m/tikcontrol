import { useState } from "react";
export function Theme() {
  const [light, set] = useState(document.body.classList.contains("light"));
  return (
    <button
      className="refresh"
      onClick={() => {
        document.body.classList.toggle("light", !light);
        localStorage.setItem("theme", light ? "dark" : "light");
        set(!light);
      }}
    >
      Use {light ? "dark" : "light"} theme
    </button>
  );
}
