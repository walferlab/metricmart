const ProductCardSkeleton = () => {
  return (
    <div className="flex flex-col gap-1.5 animate-pulse w-full" aria-hidden="true">
      <div className="aspect-square w-full bg-gray-200 rounded-xl border border-gray-200/60" />
      <div className="h-3.5 bg-gray-200 rounded-md w-4/5 mt-0.5" />
      <div className="h-4 bg-gray-200 rounded-md w-1/3" />
    </div>
  );
};

export default ProductCardSkeleton;
