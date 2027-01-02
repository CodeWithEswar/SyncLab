import { ExpandableTable } from '../../../features/local-storage/ExpandableTable';

import {
  Table,
  TableCaption,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@synclab/ui';
export default function Example() {
  return (
    <ExpandableTable title="Local revisions">
      <Table>
        <TableCaption>Example records</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Record</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Draft 01</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </ExpandableTable>
  );
}
