import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { PropsWithChildren } from "react";

/**
 * Raíz HTML web (static/server). El splash vive en el HTML estático y se ve
 * antes de que el bundle JS cargue; React lo quita al montar (`#mesa-boot-splash`).
 */
export default function Root({ children }: PropsWithChildren) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();

  return (
    <html lang="es" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
#mesa-boot-splash {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  margin: 0;
  background: #FFFFFF;
  color: #0F1115;
  font-family: system-ui, -apple-system, Segoe UI, sans-serif;
}
#mesa-boot-splash .mesa-mark {
  font-size: 40px;
  font-weight: 700;
  letter-spacing: 1px;
  line-height: 1.1;
}
#mesa-boot-splash .mesa-spinner {
  width: 28px;
  height: 28px;
  border: 3px solid #E4E6EA;
  border-top-color: #0F1115;
  border-radius: 50%;
  animation: mesa-spin 0.8s linear infinite;
}
@keyframes mesa-spin {
  to { transform: rotate(360deg); }
}
`,
          }}
        />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        <div id="mesa-boot-splash" role="progressbar" aria-label="MESA">
          <div className="mesa-mark">MESA</div>
          <div className="mesa-spinner" aria-hidden="true" />
        </div>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
