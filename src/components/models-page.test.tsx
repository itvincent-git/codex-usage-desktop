// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ModelsPage } from "@/components/models-page";
import type { ModelPricingCatalogResponse } from "@/lib/api";

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("@/components/range-switcher", () => ({ RangeSwitcher: () => <div data-testid="range-switcher" /> }));

const emptyOverview = { models: [], daily: [], days: 30 };

const entry = (index: number, provider = index % 2 ? "openai" : "anthropic") => ({
  model: `model-${String(index).padStart(2, "0")}`,
  provider,
  pricingStatus: "priced" as const,
  inputCostPerMillionTokens: index,
  cachedInputCostPerMillionTokens: index / 2,
  outputCostPerMillionTokens: null,
});

describe("ModelsPage pricing catalog", () => {
  beforeAll(() => {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => undefined;
    Element.prototype.releasePointerCapture = () => undefined;
    Element.prototype.scrollIntoView = () => undefined;
  });
  beforeEach(() => invokeMock.mockReset());

  it("defaults to usage and lazily loads the catalog only once", async () => {
    invokeMock.mockResolvedValue({ isLimited: false, models: [entry(1)] });
    render(<ModelsPage overview={emptyOverview} range="30d" onRangeChange={vi.fn()} />);

    expect(screen.getByTestId("range-switcher")).toBeInTheDocument();
    expect(invokeMock).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));
    fireEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));

    await screen.findByText("model-01");
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenCalledWith("fetch_model_pricing_catalog");
    expect(screen.queryByTestId("range-switcher")).not.toBeInTheDocument();
  });

  it("refreshes once, updates the catalog, and reloads usage costs", async () => {
    let resolveRefresh!: (value: ModelPricingCatalogResponse) => void;
    const refreshPromise = new Promise<ModelPricingCatalogResponse>((resolve) => {
      resolveRefresh = resolve;
    });
    invokeMock.mockImplementation((command: string) => command === "refresh_model_pricing"
      ? refreshPromise
      : Promise.resolve({ isLimited: false, models: [entry(1)] }));
    const onPricingRefreshed = vi.fn().mockResolvedValue(undefined);
    render(<ModelsPage overview={emptyOverview} range="30d" onRangeChange={vi.fn()} onPricingRefreshed={onPricingRefreshed} />);
    await userEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));
    await screen.findByText("model-01");

    const refresh = screen.getByRole("button", { name: "Refresh pricing" });
    await userEvent.click(refresh);
    fireEvent.click(refresh);

    expect(refresh).toBeDisabled();
    expect(invokeMock.mock.calls.filter(([command]) => command === "refresh_model_pricing")).toHaveLength(1);
    resolveRefresh({ isLimited: false, models: [entry(2)] });
    await screen.findByText("model-02");
    await waitFor(() => expect(onPricingRefreshed).toHaveBeenCalledTimes(1));
    expect(refresh).not.toBeDisabled();
  });

  it("keeps the existing catalog and shows an error when refresh fails", async () => {
    invokeMock.mockResolvedValueOnce({ isLimited: false, models: [entry(1)] });
    invokeMock.mockRejectedValueOnce(new Error("offline"));
    render(<ModelsPage overview={emptyOverview} range="30d" onRangeChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));
    await screen.findByText("model-01");

    await userEvent.click(screen.getByRole("button", { name: "Refresh pricing" }));

    await screen.findByText("Failed to load the pricing catalog.");
    expect(screen.getByText("model-01")).toBeInTheDocument();
  });

  it("searches, filters providers, paginates, and resets pagination", async () => {
    invokeMock.mockResolvedValue({ isLimited: false, models: Array.from({ length: 55 }, (_, index) => entry(index + 1)) });
    render(<ModelsPage overview={emptyOverview} range="30d" onRangeChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));
    await screen.findByText("model-01");

    expect(screen.queryByText("model-55")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("model-55")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Search models or providers..." }), "MODEL-03");
    expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
    expect(screen.getByText("model-03")).toBeInTheDocument();

    await userEvent.clear(screen.getByRole("textbox", { name: "Search models or providers..." }));
    await userEvent.click(screen.getByRole("combobox", { name: "Provider" }));
    await userEvent.click(await screen.findByRole("option", { name: "openai" }));
    expect(screen.queryByText("model-02")).not.toBeInTheDocument();
    expect(screen.getByText("model-01")).toBeInTheDocument();
  });

  it("formats free and missing values and shows limited, empty, and error states", async () => {
    invokeMock.mockResolvedValueOnce({ isLimited: true, models: [{ ...entry(1), pricingStatus: "free", inputCostPerMillionTokens: 0, cachedInputCostPerMillionTokens: 0 }] });
    const { unmount } = render(<ModelsPage overview={emptyOverview} range="30d" onRangeChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));
    const row = await screen.findByRole("row", { name: /model-01/ });
    expect(within(row).getAllByText("Free")).toHaveLength(2);
    expect(within(row).getByText("—")).toBeInTheDocument();
    expect(screen.getByText(/limited built-in/)).toBeInTheDocument();
    unmount();

    invokeMock.mockResolvedValueOnce({ isLimited: false, models: [] });
    const second = render(<ModelsPage overview={emptyOverview} range="30d" onRangeChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));
    await screen.findByText("No pricing entries match your filters.");
    second.unmount();

    invokeMock.mockRejectedValueOnce(new Error("offline"));
    render(<ModelsPage overview={emptyOverview} range="30d" onRangeChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));
    await waitFor(() => expect(screen.getByText("Failed to load the pricing catalog.")).toBeInTheDocument());
  });

  it("puts direct providers first and searches the provider picker without changing the filter", async () => {
    invokeMock.mockResolvedValue({ isLimited: false, models: ["azure", "openrouter", "openai", "anthropic", "gemini", "deepseek"].map((provider, index) => entry(index + 1, provider)) });
    render(<ModelsPage overview={emptyOverview} range="30d" onRangeChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "Pricing Catalog" }));
    await screen.findByText("model-01");
    const picker = screen.getByRole("combobox", { name: "Provider" });
    await userEvent.click(picker);

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["All providers", "anthropic", "deepseek", "gemini", "openai", "azure", "openrouter"]);
    const search = screen.getByRole("combobox", { name: "Search providers..." });
    expect(search).toHaveFocus();
    await userEvent.type(search, "  OPENA  ");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["All providers", "openai"]);
    expect(screen.getByText("model-01")).toBeInTheDocument();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(picker).toHaveTextContent("openai");
    expect(screen.queryByText("model-01")).not.toBeInTheDocument();
    expect(screen.getByText("model-03")).toBeInTheDocument();

    await userEvent.click(picker);
    expect(screen.getByRole("combobox", { name: "Search providers..." })).toHaveValue("");
    expect(screen.getByRole("option", { name: "openai" })).toHaveAttribute("aria-selected", "true");
    await userEvent.type(screen.getByRole("combobox", { name: "Search providers..." }), "missing");
    expect(screen.getByText("No providers found.")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(picker).toHaveFocus();
    expect(picker).toHaveTextContent("openai");
    await userEvent.click(picker);
    await userEvent.click(screen.getByRole("option", { name: "All providers" }));
    expect(screen.getByText("model-01")).toBeInTheDocument();
  });
});
