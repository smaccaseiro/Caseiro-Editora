import EbookReader, { EbookReaderProps } from './EbookReader';

export type { EbookReaderProps, ReaderProgressUpdate } from './EbookReader';

export default function ReaderModal(props: EbookReaderProps) {
  return <EbookReader {...props} />;
}
