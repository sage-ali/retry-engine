import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as http from 'http';
import * as net from 'net';
import * as supertest from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';

jest.setTimeout(30_000);

async function startMock(handler: (req: http.IncomingMessage, res: http.ServerResponse) => void) {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    stop: () => new Promise<void>((res, rej) => server.close((e) => (e ? rej(e) : res()))),
  };
}

async function pollStatus(server: any, id: string, target: string, ms = 12_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const { body } = await supertest(server).get(`/requests/${id}`);
    if (body.status === target) return body;
    await new Promise((r) => setTimeout(r, 300));
  }
  const { body } = await supertest(server).get(`/requests/${id}`);
  throw new Error(`Timeout: request ${id} stuck at '${body.status}', expected '${target}'`);
}

describe('Request lifecycle (E2E)', () => {
  let app: INestApplication;
  let ds: DataSource;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    ds = module.get(DataSource);
  });

  afterAll(() => app.close());

  beforeEach(() => ds.query('TRUNCATE TABLE requests CASCADE'));

  describe('POST /request validation', () => {
    it('returns 400 when url is missing', async () => {
      const res = await supertest(app.getHttpServer()).post('/request').send({ method: 'GET' });
      expect(res.status).toBe(400);
    });

    it('returns 400 when method is not in the allowed list', async () => {
      const res = await supertest(app.getHttpServer())
        .post('/request')
        .send({ url: 'http://example.com', method: 'BREW' });
      expect(res.status).toBe(400);
    });

    it('returns 201 with id and status:pending for a valid payload', async () => {
      const res = await supertest(app.getHttpServer())
        .post('/request')
        .send({ url: 'http://example.com', method: 'GET' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: 'pending' });
      expect(typeof res.body.id).toBe('string');
    });
  });

  describe('GET /requests', () => {
    it('returns 404 for an unknown request id', async () => {
      const res = await supertest(app.getHttpServer()).get(
        '/requests/00000000-0000-0000-0000-000000000000',
      );
      expect(res.status).toBe(404);
    });

    it('filters results by status', async () => {
      const res = await supertest(app.getHttpServer()).get('/requests?status=completed');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      res.body.forEach((r: { status: string }) => expect(r.status).toBe('completed'));
    });
  });

  describe('Worker lifecycle', () => {
    it('2xx target → reaches completed with result and one attempt recorded', async () => {
      const mock = await startMock((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      });
      try {
        const { body: { id } } = await supertest(app.getHttpServer())
          .post('/request')
          .send({ url: mock.url, method: 'GET' });

        const final = await pollStatus(app.getHttpServer(), id, 'completed');

        expect(final.attemptCount).toBe(1);
        expect(final.result).toEqual({ success: true });
        expect(final.attempts).toHaveLength(1);
        expect(final.attempts[0]).toMatchObject({ attemptNumber: 1, statusCode: 200 });
      } finally {
        await mock.stop();
      }
    });

    it('4xx target → fails after 1 attempt with no retry regardless of maxRetries', async () => {
      const mock = await startMock((_req, res) => {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({}));
      });
      try {
        const { body: { id } } = await supertest(app.getHttpServer())
          .post('/request')
          .send({ url: mock.url, method: 'GET', maxRetries: 5 });

        const final = await pollStatus(app.getHttpServer(), id, 'failed');

        expect(final.attemptCount).toBe(1);
        expect(final.lastError).toBe('HTTP 404');
        expect(final.attempts).toHaveLength(1);
      } finally {
        await mock.stop();
      }
    });

    it('persistent 5xx → retries then fails after maxRetries exhausted', async () => {
      const mock = await startMock((_req, res) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({}));
      });
      try {
        const { body: { id } } = await supertest(app.getHttpServer())
          .post('/request')
          .send({ url: mock.url, method: 'GET', maxRetries: 3, backoffMs: 100 });

        const final = await pollStatus(app.getHttpServer(), id, 'failed');

        expect(final.attemptCount).toBe(3);
        expect(final.lastError).toBe('HTTP 500');
        expect(final.attempts).toHaveLength(3);
        expect(final.attempts.map((a: { statusCode: number }) => a.statusCode)).toEqual([
          500, 500, 500,
        ]);
      } finally {
        await mock.stop();
      }
    });

    it('5xx then 2xx → completed after one retry with correct attempt history', async () => {
      let calls = 0;
      const mock = await startMock((_req, res) => {
        if (calls++ === 0) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({}));
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ recovered: true }));
        }
      });
      try {
        const { body: { id } } = await supertest(app.getHttpServer())
          .post('/request')
          .send({ url: mock.url, method: 'GET', maxRetries: 3, backoffMs: 100 });

        const final = await pollStatus(app.getHttpServer(), id, 'completed');

        expect(final.attemptCount).toBe(2);
        expect(final.result).toEqual({ recovered: true });
        expect(final.attempts).toHaveLength(2);
        expect(final.attempts[0].statusCode).toBe(500);
        expect(final.attempts[1].statusCode).toBe(200);
      } finally {
        await mock.stop();
      }
    });
  });
});
