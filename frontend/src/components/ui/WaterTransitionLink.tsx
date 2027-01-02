import type { MouseEvent } from "react";
import { Link, NavLink, useLocation, type LinkProps, type NavLinkProps } from "react-router";
import { useWaterTransitionStore } from "../../stores/waterTransition.store";

interface WaterFloodProps {
  enableFlood?: boolean;
}

type WaterTransitionLinkProps = LinkProps & WaterFloodProps;
type WaterTransitionNavLinkProps = NavLinkProps & WaterFloodProps;

function tryStartWaterFlood(
  event: MouseEvent<HTMLAnchorElement>,
  targetPath: string | null,
  currentPathname: string,
  shouldFlood: boolean,
  startFlood: (path: string) => void,
) {
  if (
    !shouldFlood ||
    !targetPath ||
    targetPath === currentPathname ||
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
}

export function WaterTransitionLink({
  to,
  enableFlood,
  onClick,
  ...rest
}: WaterTransitionLinkProps) {
  const { pathname } = useLocation();
  const startFlood = useWaterTransitionStore((s) => s.startFlood);
  const targetPath = typeof to === "string" ? to : null;
  const shouldFlood = Boolean(targetPath && (enableFlood ?? targetPath === "/login"));

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    tryStartWaterFlood(event, targetPath, pathname, shouldFlood, startFlood);
  };

  return <Link to={to} onClick={handleClick} {...rest} />;
}

export function WaterTransitionNavLink({
  to,
  enableFlood = false,
  onClick,
  ...rest
}: WaterTransitionNavLinkProps) {
  const { pathname } = useLocation();
  const startFlood = useWaterTransitionStore((s) => s.startFlood);
  const targetPath = typeof to === "string" ? to : null;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    tryStartWaterFlood(event, targetPath, pathname, enableFlood, startFlood);
  };

  return <NavLink to={to} onClick={handleClick} {...rest} />;
}
