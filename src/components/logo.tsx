import Svg, {Ellipse, Rect} from 'react-native-svg';

/** The ring mark from the mockups' sidebar, drawn so no image asset is needed. */
export function Logo({size = 36}: {size?: number}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      accessibilityLabel="ORCI"
    >
      <Rect x={0} y={0} width={40} height={40} rx={4} fill="#ffffff" />
      <Ellipse
        cx={20}
        cy={20}
        rx={14}
        ry={9}
        fill="none"
        stroke="#000000"
        strokeWidth={5}
        transform="rotate(25 20 20)"
      />
    </Svg>
  );
}
