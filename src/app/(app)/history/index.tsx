import {Redirect} from 'expo-router';

import {Routes} from '@/constants/routes';

/** 기록 lives in the practice tab now; old links to /history land there. */
export default function HistoryRedirect() {
  return <Redirect href={Routes.practice} />;
}
