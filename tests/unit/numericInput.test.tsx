import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { NumericInput } from "@/components/NumericInput";
import { fromDisplayWeightGrams, toDisplayWeightGrams } from "@/domain/meals";

function CookedWeightHarness({ ratio = 2.25 }: { ratio?: number }) {
  const [rawGrams, setRawGrams] = useState(100);
  const displayGrams = toDisplayWeightGrams(rawGrams, "raw", "cooked", ratio);

  return (
    <div>
      <NumericInput
        ariaLabel="熟重克重"
        value={displayGrams}
        min={0}
        max={10000}
        decimals={1}
        formatKey={`cooked:${ratio}`}
        onCommit={(next) => {
          if (next == null) return;
          setRawGrams(fromDisplayWeightGrams(next, "raw", "cooked", ratio));
        }}
      />
      <span data-testid="stored-raw">{rawGrams}</span>
    </div>
  );
}

describe("NumericInput", () => {
  it("allows clearing while focused without snapping back to 0 and converts 300g cooked rice without 299.9 drift", () => {
    render(<CookedWeightHarness ratio={2.25} />);
    const input = screen.getByLabelText("熟重克重") as HTMLInputElement;
    expect(input.value).toBe("225");

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "" } });
    expect(input.value).toBe("");

    fireEvent.change(input, { target: { value: "3" } });
    expect(input.value).toBe("3");

    fireEvent.change(input, { target: { value: "30" } });
    expect(input.value).toBe("30");

    fireEvent.change(input, { target: { value: "300" } });
    expect(input.value).toBe("300");

    fireEvent.blur(input);
    expect(input.value).toBe("300");
    expect(screen.getByTestId("stored-raw").textContent).toBe("133.33");
  });

  it("preserves trailing decimal point during typing and commits nullable empty values when allowEmpty=true", () => {
    const onCommit = vi.fn();
    render(
      <NumericInput
        ariaLabel="可选最小克重"
        allowEmpty
        value={null}
        min={0}
        max={10000}
        decimals={1}
        onCommit={onCommit}
      />,
    );
    const input = screen.getByLabelText("可选最小克重") as HTMLInputElement;
    expect(input.value).toBe("");

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "12." } });
    expect(input.value).toBe("12.");
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "12.5" } });
    expect(onCommit).toHaveBeenLastCalledWith(12.5);

    fireEvent.change(input, { target: { value: "" } });
    expect(onCommit).toHaveBeenLastCalledWith(null);
    fireEvent.blur(input);
    expect(input.value).toBe("");
  });
});
