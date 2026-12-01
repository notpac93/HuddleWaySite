import { createServer } from 'node:http';

createServer((request, response) => {
  if (request.url !== '/public/live-scores-template.csv') {
    response.writeHead(404).end();
    return;
  }

  response.writeHead(200, {
    'Content-Type': 'text/csv',
    'Content-Disposition': 'attachment; filename="live-scores-template.csv"',
  });
  response.end('Event Name,Division Name,Team Name,Challenge Name,Score\r\n');
}).listen(Number(process.env.PLAYWRIGHT_SCORE_TEMPLATE_PORT), '127.0.0.1');
