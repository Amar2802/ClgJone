import React from "react";
import { Button } from "@/components/ui/button";

export const EmptyState = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  className = "",
}) => {
  return (
    <div
      className={`rounded-2xl bg-white p-8 sm:p-12 text-center border border-dashed border-[#DED7CC] flex flex-col items-center justify-center max-w-xl mx-auto my-4 ${className}`}
    >
      {Icon && (
        <div className="w-12 h-12 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] flex items-center justify-center text-[#74706A] mb-3.5">
          <Icon className="w-6 h-6 stroke-[1.75]" />
        </div>
      )}
      <h3 className="font-display font-semibold text-base sm:text-lg text-[#26364A]">
        {title}
      </h3>
      {description && (
        <p className="text-xs sm:text-sm text-[#74706A] mt-1.5 max-w-sm leading-relaxed">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <Button
          type="button"
          onClick={onAction}
          variant="default"
          size="sm"
          className="mt-5 rounded-lg text-xs"
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
};

export default EmptyState;
