import Svg, {Path, Rect} from 'react-native-svg';

/**
 * The ORCI mark: a tilted ring whose inner opening leans more steeply than the outer edge.
 * Traced from the logo image as two rotated ellipses, so no image asset is needed.
 */
const MARK =
  'M1092.8 404.6A534 279 -25.8 1 0 131.2 869.4A534 279 -25.8 1 0 1092.8 404.6Z' +
  'M856.5 411.6A333 176 -41.2 1 0 355.5 850.4A333 176 -41.2 1 0 856.5 411.6Z';

export function Logo({size = 36}: {size?: number}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="32 57 1160 1160"
      accessibilityLabel="ORCI"
    >
      <Rect x={32} y={57} width={1160} height={1160} rx={116} fill="#ffffff" />
      <Path d={MARK} fill="#000000" fillRule="evenodd" />
    </Svg>
  );
}
