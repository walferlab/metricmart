const ProductCardSkeleton = () => {
  return (
    <div className="flex flex-col gap-2 animate-pulse w-full" aria-hidden="true">
      <div className="aspect-square w-full bg-surface-secondary rounded-2xl border border-black/[0.04]" />
      <div className="h-4 bg-surface-secondary rounded-full w-4/5 mt-1" />
      <div className="h-3 bg-surface-secondary rounded-full w-1/2" />
      <div className="h-4 bg-surface-secondary rounded-full w-1/4" />
    </div>
  );
};

export default ProductCardSkeleton;
