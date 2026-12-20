import Svg, {Circle, Path} from 'react-native-svg';

import type {NavItemKey} from '@/constants/routes';

/**
 * Menu icons (option 1 "thin line" on the mockup canvas). Drawn with SVG so iOS, Android and
 * web look the same; SF Symbols had no fallback off iOS.
 */
export function NavIcon({
  name,
  color,
  size = 24,
}: {
  name: NavItemKey;
  color: string;
  size?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SHAPES[name]}
    </Svg>
  );
}

const SHAPES: Record<NavItemKey, React.ReactNode> = {
  home: <Path d="M4 10.5 12 4l8 6.5V20H4z" />,
  scores: (
    <>
      <Path d="M9 18V5l11-2v13" />
      <Circle cx={6} cy={18} r={3} />
      <Circle cx={17} cy={16} r={3} />
    </>
  ),
  practice: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M10 8.5v7l6-3.5z" />
    </>
  ),
  history: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </>
  ),
  groups: (
    <>
      <Circle cx={9} cy={8} r={3.5} />
      <Path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" />
      <Path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .6 3.2 2.5 3.5 5.5" />
    </>
  ),
  settings: (
    <>
      <Path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <Circle cx={15} cy={7} r={2} />
      <Circle cx={9} cy={17} r={2} />
    </>
  ),
};
