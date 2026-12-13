import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { ContributorSearchComponent } from './contributor-search.component';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ToastrService } from 'ngx-toastr';

function item(
  repo: string,
  createdAt: string,
  extra: Record<string, unknown> = {},
) {
  return {
    title: `${repo} ${createdAt}`,
    html_url: `https://github.com/c2siorg/${repo}/pull/1`,
    repository_url: `https://api.github.com/repos/c2siorg/${repo}`,
    created_at: createdAt,
    updated_at: createdAt,
    closed_at: null,
    merged_at: null,
    ...extra,
  };
}

/** A local-time ISO timestamp, so boundary tests don't depend on the time zone. */
function local(date: string, time: string): string {
  return new Date(`${date}T${time}`).toISOString();
}

describe('ContributorSearchComponent', () => {
  let component: ContributorSearchComponent;
  let fixture: ComponentFixture<ContributorSearchComponent>;
  let queryParams: BehaviorSubject<Params>;
  let router: Router;

  async function setup(params: Params = {}) {
    queryParams = new BehaviorSubject<Params>(params);
    await TestBed.configureTestingModule({
      imports: [ContributorSearchComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams } },
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ToastrService,
          useValue: jasmine.createSpyObj('ToastrService', ['success', 'error']),
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(ContributorSearchComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  /** Loads data as if a search had finished. */
  function load(issues: any[], pullRequests: any[]) {
    component.issues = issues;
    component.pullRequests = pullRequests;
    component.userProfile = {
      login: 'dev',
      avatar_url: '',
      html_url: '',
      name: null,
      bio: null,
      location: null,
      followers: 0,
      following: 0,
      created_at: '2020-01-01T00:00:00Z',
    };
    component.extractRepositories();
    component.applyFilters();
  }

  afterEach(() => jasmine.clock().uninstall());

  it('should create', async () => {
    await setup();
    expect(component).toBeTruthy();
  });

  describe('date range', () => {
    beforeEach(async () => {
      await setup();
    });

    it('should include items created on the boundary days', () => {
      load(
        [
          item('Webiu', local('2026-06-01', '00:00:00')),
          item('Webiu', local('2026-05-31', '23:59:59')),
        ],
        [
          item('Webiu', local('2026-06-30', '23:59:00')),
          item('Webiu', local('2026-07-01', '00:00:01')),
        ],
      );

      component.dateFrom = '2026-06-01';
      component.dateTo = '2026-06-30';
      component.onDateChange();

      expect(component.filteredIssues.length).toBe(1);
      expect(component.filteredPullRequests.length).toBe(1);
      expect(component.datePreset).toBe('custom');
    });

    it('should work with only a start or only an end date', () => {
      load(
        [
          item('Webiu', local('2026-01-10', '12:00:00')),
          item('Webiu', local('2026-08-10', '12:00:00')),
        ],
        [],
      );

      component.dateFrom = '2026-05-01';
      component.onDateChange();
      expect(component.filteredIssues.length).toBe(1);

      component.dateFrom = null;
      component.dateTo = '2026-05-01';
      component.onDateChange();
      expect(component.filteredIssues.length).toBe(1);
      expect(component.filteredIssues[0].created_at).toContain('2026-01-10');
    });

    it('should set dates from presets', () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 11, 13, 15, 0, 0));
      load([], []);

      const select = (value: string) =>
        component.onPresetChange({ target: { value } } as unknown as Event);

      select('30d');
      expect([component.dateFrom, component.dateTo]).toEqual([
        '2026-11-13',
        '2026-12-13',
      ]);
      select('3m');
      expect(component.dateFrom).toBe('2026-09-13');
      select('6m');
      expect(component.dateFrom).toBe('2026-06-13');
      select('year');
      expect(component.dateFrom).toBe('2026-01-01');
      select('');
      expect([component.dateFrom, component.dateTo]).toEqual([null, null]);
    });

    it('should combine with the repo and status filters', () => {
      load(
        [],
        [
          item('Webiu', local('2026-06-10', '10:00:00'), {
            merged_at: local('2026-06-11', '10:00:00'),
            closed_at: local('2026-06-11', '10:00:00'),
          }),
          item('Webiu', local('2026-06-12', '10:00:00')),
          item('RayZed', local('2026-06-12', '10:00:00'), {
            merged_at: local('2026-06-13', '10:00:00'),
            closed_at: local('2026-06-13', '10:00:00'),
          }),
          item('Webiu', local('2025-01-01', '10:00:00'), {
            merged_at: local('2025-01-02', '10:00:00'),
            closed_at: local('2025-01-02', '10:00:00'),
          }),
        ],
      );

      component.selectedRepo = 'Webiu';
      component.selectedStatus = 'merged';
      component.dateFrom = '2026-06-01';
      component.dateTo = '2026-06-30';
      component.onDateChange();

      expect(component.filteredPullRequests.length).toBe(1);
      expect(component.filteredPullRequests[0].created_at).toContain(
        '2026-06-10',
      );
    });

    it('should show an error and leave the list unfiltered for an inverted range', () => {
      load(
        [
          item('Webiu', local('2026-01-10', '12:00:00')),
          item('Webiu', local('2026-08-10', '12:00:00')),
        ],
        [],
      );

      component.dateFrom = '2026-07-01';
      component.dateTo = '2026-06-01';
      component.onDateChange();
      fixture.detectChanges();

      expect(component.dateError).toBe('Start date is after end date');
      expect(component.filteredIssues.length).toBe(2);
      expect(fixture.nativeElement.textContent).toContain(
        'Start date is after end date',
      );
      expect(fixture.nativeElement.querySelector('.range-summary')).toBeNull();
    });

    it('should summarise the range', () => {
      load(
        [item('Webiu', local('2026-06-05', '12:00:00'))],
        [
          item('Webiu', local('2026-06-05', '12:00:00'), {
            merged_at: local('2026-06-06', '12:00:00'),
            closed_at: local('2026-06-06', '12:00:00'),
          }),
          item('Webiu', local('2026-06-07', '12:00:00')),
          item('Webiu', local('2025-06-07', '12:00:00')),
        ],
      );

      component.dateFrom = '2026-06-01';
      component.onDateChange();
      fixture.detectChanges();

      expect(component.rangeSummary).toEqual({
        prsOpened: 2,
        prsMerged: 1,
        issuesOpened: 1,
      });
      expect(
        fixture.nativeElement.querySelector('.range-summary').textContent,
      ).toContain('2 PRs opened');
    });

    it('should keep the range in the URL and clear it', () => {
      load([item('Webiu', local('2025-01-01', '12:00:00'))], []);

      component.dateFrom = '2026-06-01';
      component.onDateChange();
      expect(router.navigate).toHaveBeenCalledWith(
        [],
        jasmine.objectContaining({
          queryParams: { from: '2026-06-01', to: null },
          queryParamsHandling: 'merge',
        }),
      );
      expect(component.filteredIssues.length).toBe(0);

      component.clearDates();
      expect(component.filteredIssues.length).toBe(1);
      expect(component.datePreset).toBe('');
    });
  });

  it('should restore the range from query params on init', async () => {
    await setup({ username: 'dev', from: '2026-06-01', to: 'not-a-date' });
    const http = TestBed.inject(HttpTestingController);

    expect(component.dateFrom).toBe('2026-06-01');
    expect(component.dateTo).toBeNull();
    expect(component.datePreset).toBe('custom');

    http
      .expectOne((r) => r.url.endsWith('/contributor/stats/dev'))
      .flush({
        issues: [
          item('Webiu', local('2026-07-01', '12:00:00')),
          item('Webiu', local('2026-01-01', '12:00:00')),
        ],
        pullRequests: [],
      });
    http
      .expectOne((r) => r.url.endsWith('/user/profile/dev'))
      .flush({ login: 'dev', created_at: '2020-01-01T00:00:00Z' });
    await new Promise((resolve) => setTimeout(resolve));

    expect(component.issues.length).toBe(2);
    expect(component.filteredIssues.length).toBe(1);
  });
});
