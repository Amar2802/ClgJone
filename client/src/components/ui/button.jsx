import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { cn } from "@/utils/helpers";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium ring-offset-background transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65D3A] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[#C65D3A] text-white hover:bg-[#A94A2D] shadow-xs active:scale-[0.99]",
        secondary: "bg-[#26364A] text-white hover:bg-[#1B2735] shadow-xs active:scale-[0.99]",
        outline: "border border-[#DED7CC] text-[#26364A] bg-white hover:bg-[#F1EAE0] active:scale-[0.99]",
        ghost: "text-[#26364A] hover:bg-[#F1EAE0] active:scale-[0.99]",
        accent: "bg-[#D6A84F] text-[#242424] hover:bg-[#C99A41] active:scale-[0.99] font-semibold shadow-xs",
        hero: "bg-[#C65D3A] text-white hover:bg-[#A94A2D] shadow-sm font-semibold active:scale-[0.99]",
        "hero-outline": "border border-[#26364A] text-[#26364A] bg-white hover:bg-[#F1EAE0] font-semibold active:scale-[0.99]",
        destructive: "bg-[#B94A48] text-white hover:bg-[#A33B39] shadow-xs active:scale-[0.99]",
        link: "text-[#C65D3A] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-lg px-3 text-xs",
        lg: "h-12 rounded-xl px-7 text-base",
        xl: "h-13 rounded-xl px-8 text-base",
        icon: "h-10 w-10 rounded-xl",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

const Button = React.forwardRef(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };