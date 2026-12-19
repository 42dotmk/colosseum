import { TableContainer, Table, TableHead, TableRow, TableCell, TableBody } from '@mui/material';
import _ from 'lodash';
import EmptySectionPlaceholder from '../../../components/EmptySectionPlaceholder';

export type SubmissionTestCase = {
  input: string;
  expected: string;
  actual: string;
  logs: string;
  status: string;
};

export type SubmissionRow = {
  language: string;
  code: string[];
  status: string;
  testCases: SubmissionTestCase[];
};

type Props = {
  activeRow: SubmissionRow | undefined;
  data: SubmissionRow[];
  handleRowClick: (submission: SubmissionRow) => void;
};

const SubmissionsTable = ({ activeRow, data, handleRowClick }: Props) => {
  if (data.length === 0) {
    return <EmptySectionPlaceholder message="There are currently no submissions." />;
  }

  return (
    <TableContainer style={{ width: 'inherit' }}>
      <Table>
        <TableHead>
          <TableRow>
            <TableCell>NAME</TableCell>
            <TableCell>LANGUAGE</TableCell>
            <TableCell>STATUS</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {data.map((submission, index) => {
            const isActiveRow = _.isEqual(submission, activeRow);
            const totalPassedCases = submission.testCases.filter(
              ({ status }) => status === 'Passed',
            ).length;
            const totalCases = submission.testCases.length;

            return (
              <TableRow
                key={index}
                hover
                onClick={() => handleRowClick(submission)}
                sx={{
                  bgcolor: isActiveRow ? 'text.disabled' : 'transparent',
                  '&:hover': {
                    cursor: 'pointer',
                  },
                }}
              >
                <TableCell component="th" scope="row">
                  Submission #{data.length - index}
                </TableCell>
                <TableCell>{submission.language}</TableCell>
                <TableCell style={{ color: submission.status === 'Passed' ? 'green' : '#d32f2f' }}>
                  {submission.status} {totalPassedCases}/{totalCases}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
};
export default SubmissionsTable;
