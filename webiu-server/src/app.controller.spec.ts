import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { ConfigService } from '@nestjs/config';
import { GithubService } from './github/github.service';

describe('AppController', () => {
  let controller: AppController;
  const rateLimit = {
    limited: false,
    resources: {
      core: {
        limit: 5000,
        remaining: 4210,
        resetAt: '2026-12-13T10:00:00.000Z',
        limited: false,
      },
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue('development'),
          },
        },
        {
          provide: GithubService,
          useValue: {
            getRateLimitStatus: jest.fn().mockReturnValue(rateLimit),
          },
        },
      ],
    }).compile();

    controller = module.get<AppController>(AppController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getRoot', () => {
    it('should return welcome message', () => {
      expect(controller.getRoot()).toBe('Welcome to the Webiu API');
    });
  });

  describe('getTest', () => {
    it('should return server status message', () => {
      const result = controller.getTest();
      expect(result).toEqual({
        message: 'Server is running and working fine!',
      });
    });
  });

  describe('healthCheck', () => {
    it('should include the GitHub rate-limit status', () => {
      const result = controller.healthCheck();
      expect(result.status).toBe('ok');
      expect(result.github).toEqual(rateLimit);
    });
  });
});
