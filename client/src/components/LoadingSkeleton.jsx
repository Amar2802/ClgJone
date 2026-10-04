import React from "react";

export const SkeletonCard = ({ className = "" }) => (
  <div className={`bg-white rounded-2xl border border-[#DED7CC] p-5 shadow-xs animate-pulse ${className}`}>
    <div className="flex items-center gap-3 mb-4">
      <div className="w-12 h-12 rounded-full bg-[#F1EAE0]" />
      <div className="flex-1 space-y-2">
        <div className="h-4 bg-[#F1EAE0] rounded-md w-3/4" />
        <div className="h-3 bg-[#F1EAE0] rounded-md w-1/2" />
      </div>
    </div>
    <div className="space-y-2 mb-4">
      <div className="h-3 bg-[#F1EAE0] rounded-md w-full" />
      <div className="h-3 bg-[#F1EAE0] rounded-md w-4/5" />
    </div>
    <div className="h-9 bg-[#F1EAE0] rounded-lg w-full mt-2" />
  </div>
);

export const MatchCardSkeleton = () => (
  <div className="bg-white rounded-2xl border border-[#DED7CC] p-5 shadow-xs animate-pulse flex flex-col justify-between">
    <div className="flex justify-between items-start mb-4">
      <div className="h-6 w-20 bg-[#F1EAE0] rounded-md" />
      <div className="h-6 w-6 bg-[#F1EAE0] rounded-full" />
    </div>
    <div className="flex flex-col items-center text-center my-2">
      <div className="w-16 h-16 rounded-full bg-[#F1EAE0] mb-3" />
      <div className="h-4 bg-[#F1EAE0] rounded-md w-28 mb-1.5" />
      <div className="h-3 bg-[#F1EAE0] rounded-md w-20 mb-1" />
      <div className="h-3 bg-[#F1EAE0] rounded-md w-32" />
    </div>
    <div className="flex gap-2 justify-center my-3">
      <div className="h-5 w-14 bg-[#F1EAE0] rounded-md" />
      <div className="h-5 w-14 bg-[#F1EAE0] rounded-md" />
    </div>
    <div className="h-8 bg-[#F1EAE0] rounded-lg w-full mt-3" />
  </div>
);

export const EventCardSkeleton = () => (
  <div className="bg-white rounded-2xl border border-[#DED7CC] p-4 shadow-xs animate-pulse flex gap-3.5 items-start">
    <div className="w-12 h-12 rounded-xl bg-[#F1EAE0] shrink-0" />
    <div className="flex-1 space-y-2">
      <div className="h-4 bg-[#F1EAE0] rounded-md w-3/4" />
      <div className="h-3 bg-[#F1EAE0] rounded-md w-1/2" />
      <div className="h-3 bg-[#F1EAE0] rounded-md w-1/3" />
    </div>
    <div className="h-7 w-16 bg-[#F1EAE0] rounded-lg shrink-0" />
  </div>
);

export const DashboardSkeleton = () => (
  <div className="space-y-6">
    <div className="bg-white rounded-2xl border border-[#DED7CC] p-6 shadow-xs animate-pulse">
      <div className="h-6 bg-[#F1EAE0] rounded-md w-48 mb-2" />
      <div className="h-4 bg-[#F1EAE0] rounded-md w-96 mb-5" />
      <div className="h-2.5 bg-[#F1EAE0] rounded-full w-full max-w-md" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      <MatchCardSkeleton />
      <MatchCardSkeleton />
      <MatchCardSkeleton />
    </div>
  </div>
);

export default DashboardSkeleton;
