import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GbFoodForm } from "@/components/GbFoodForm";

describe("GbFoodForm (China GB 28050 smart entry)", () => {
  it("converts kJ input to kcal on blur by dividing by 4.184", () => {
    const onSubmitFood = vi.fn().mockResolvedValue({});
    render(<GbFoodForm onSubmitFood={onSubmitFood} />);

    fireEvent.click(screen.getByRole("button", { name: "kJ" }));
    const energyInput = screen.getByLabelText("能量输入（kJ）");
    fireEvent.change(energyInput, { target: { value: "1500" } });
    fireEvent.blur(energyInput);

    const convertedInput = screen.getByLabelText("能量输入（kcal）") as HTMLInputElement;
    expect(Number(convertedInput.value)).toBeCloseTo(358.5, 1);
    expect(screen.getByText(/原 1500 kJ 已转换/)).toBeInTheDocument();
  });

  it("scales per-serving nutrition facts into per-100g on submit", async () => {
    const onSubmitFood = vi.fn().mockResolvedValue({});
    render(<GbFoodForm onSubmitFood={onSubmitFood} />);

    fireEvent.change(screen.getByPlaceholderText(/山姆脱脂希腊酸奶/), {
      target: { value: "独立小包装全麦饼干" },
    });
    fireEvent.click(screen.getByRole("button", { name: "按每份包装折算" }));
    fireEvent.change(screen.getByLabelText("每份克数"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("能量输入（kcal）"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("蛋白质 (g)"), { target: { value: "2.5" } });
    fireEvent.change(screen.getByLabelText("碳水 (g)"), { target: { value: "18" } });
    fireEvent.change(screen.getByLabelText("脂肪 (g)"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("radio", { name: /开袋即食/ }));

    fireEvent.click(screen.getByRole("button", { name: "添加到个人食物库" }));

    await waitFor(() => {
      expect(onSubmitFood).toHaveBeenCalledTimes(1);
    });
    expect(onSubmitFood).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "独立小包装全麦饼干",
        kcalPer100g: 400,
        proteinPer100g: 10,
        carbsPer100g: 72,
        fatPer100g: 8,
        weightBasis: "ready_to_eat",
      }),
    );
  });

  it("shows amber warning when 4P+4C+9F deviates more than 12% from entered calories", () => {
    const onSubmitFood = vi.fn().mockResolvedValue({});
    render(<GbFoodForm onSubmitFood={onSubmitFood} />);

    fireEvent.change(screen.getByLabelText("能量输入（kcal）"), { target: { value: "1500" } });
    fireEvent.change(screen.getByLabelText("蛋白质 (g)"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("碳水 (g)"), { target: { value: "68" } });
    fireEvent.change(screen.getByLabelText("脂肪 (g)"), { target: { value: "5.5" } });

    expect(screen.getByRole("status")).toHaveTextContent(/疑似把国标千焦 \(1500 kJ\) 直接填成了大卡/);
  });
});
