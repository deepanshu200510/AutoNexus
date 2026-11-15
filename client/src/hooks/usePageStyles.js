import { useLayoutEffect } from "react";
import themeCss from "../styles/theme.css?inline";

/**
 * Every original page had its own stylesheet, and they reuse the same class
 * names (.sidebar, .modal, .panel...) with slightly different rules. Loading
 * them all at once in a single-page app would make them fight each other.
 *
 * So each page mounts ONLY its own stylesheet (plus the shared theme layer,
 * which must come after it, exactly like the old <link> order) and removes
 * it when you navigate away. useLayoutEffect runs before the browser paints,
 * so there's no flash of unstyled content.
 */
export default function usePageStyles(pageCss, { bodyClass = "" } = {}) {
    useLayoutEffect(() => {
        const sheets = (Array.isArray(pageCss) ? pageCss : [pageCss]).concat(themeCss);
        const nodes = sheets.map(css => {
            const style = document.createElement("style");
            style.setAttribute("data-page-style", "");
            style.textContent = css;
            document.head.appendChild(style);
            return style;
        });
        if (bodyClass) document.body.classList.add(bodyClass);

        return () => {
            nodes.forEach(node => node.remove());
            if (bodyClass) document.body.classList.remove(bodyClass);
        };
    }, [pageCss, bodyClass]);
}
