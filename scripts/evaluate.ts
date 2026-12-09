import 'dotenv/config';
import { runLabeledEvaluation } from '../server/evaluator.ts';

async function main() {
  console.log('Running LedgerLens Labeled Evaluation Benchmark...');
  const report = await runLabeledEvaluation();
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('Evaluation failed:', err);
  process.exit(1);
});
