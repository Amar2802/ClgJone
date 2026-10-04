import React from "react";

export const PageHeader = ({ title, subtitle, action, className = "" }) => {
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 ${className}`}>
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#26364A]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-[#74706A] mt-1">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  );
};

export default PageHeader;
