import type { MouseEvent } from "react";
import { Link, type LinkProps } from "react-router";
import { useWaterTransitionStore } from "../../stores/waterTransition.store";

interface WaterTransitionLinkProps extends LinkProps {
  enableFlood?: boolean;
}

export function WaterTransitionLink({
  to,
  enableFlood,
  onClick,
  ...rest
}: WaterTransitionLinkProps) {
  const startFlood = useWaterTransitionStore((s) => s.startFlood);
  const targetPath = typeof to === "string" ? to : null;
  const shouldFlood = Boolean(targetPath && (enableFlood ?? targetPath === "/login"));

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      !shouldFlood ||
      !targetPath ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    startFlood(targetPath);
  };

  return <Link to={to} onClick={handleClick} {...rest} />;
}
