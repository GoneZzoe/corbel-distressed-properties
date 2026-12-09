import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import Home from "@/app/page";

test("renders the project homepage through the TypeScript path alias", () => {
  expect(renderToStaticMarkup(<Home />)).toContain("Corbel Distressed Properties");
});
