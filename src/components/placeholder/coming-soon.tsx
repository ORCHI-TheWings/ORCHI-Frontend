import {ScreenBody, ScreenHeader, EmptyView} from '@/components/ui/layout';

export function ComingSoon({title}: {title: string}) {
  return (
    <>
      <ScreenHeader title={title} />
      <ScreenBody>
        <EmptyView title="준비 중이에요" />
      </ScreenBody>
    </>
  );
}
