// 초기 샘플 교적 데이터 (전교인 통합 · 가족 연결 · 심방 타임라인)
const INITIAL_MEMBERS = [
  {
    id: 'm1',
    name: '김은혜',
    role: '권사',
    gender: '여',
    avatar: '',
    isNewcomer: false,
    myGroup: true,
    group: '2교구 · 사랑3순',
    org: '여전도회',
    birthDate: '1968-11-05',
    birthType: '음력', // 2026년 음력 11월 5일 -> 양력 12월 중순 (이번 달 생일 테스트용)
    phone: '010-4821-7732',
    address: '서울시 서초구 반포대로 123, 래미안 104동 802호',
    job: '초등 방과후 미술교사',
    anniversary: '1994-05-14 (결혼기념일)',
    emergencyContact: '박영수 (배우자) · 010-3319-7732',
    isHouseholdHead: false,
    householdName: '박영수 가정',
    family: [
      { relation: '배우자', linkedId: 'm2', name: '박영수', faithStatus: '본교회 출석 (집사)' },
      { relation: '자녀', linkedId: 'm3', name: '박민준', faithStatus: '본교회 출석 (청년부)' },
      { relation: '모친', linkedId: '', name: '이순자', faithStatus: '비신자 (중보대상)' }
    ],
    registeredDate: '2008-03-09',
    registerType: '이명',
    baptismType: '성인세례',
    baptismDate: '1995-12-25',
    baptismChurch: '새소망교회',
    trainings: ['새가족반', '일대일제자반', '중보기도학교'],
    ministries: ['시온찬양대', '새가족섬김팀'],
    gifts: ['미술/디자인', '심방섬김', '요리'],
    needsVisit: false,
    pinnedPrayer: '어머님(이순자) 건강 회복과 복음 영접, 아들 민준이 취업 준비를 위해',
    visitations: [
      {
        id: 'v1',
        date: '2026-11-28',
        type: '커피·만남',
        author: '이목자 순장',
        note: '주일 2부 예배 후 카페에서 교제. 어머님 무릎 시술 후 회복 중이시며 순원들과 함께 기도하기로 함.',
        prayer: '어머님 재활 치료가 순조롭게 진행되도록',
        answered: false
      },
      {
        id: 'v2',
        date: '2026-09-12',
        type: '가정심방',
        author: '김담임 목사',
        note: '가을 대심방 진행. 가정 예배를 매주 토요일 저녁에 드리고 있어 은혜가 큼.',
        prayer: '가정 예배가 꾸준히 이어지도록',
        answered: true
      }
    ]
  },
  {
    id: 'm2',
    name: '박영수',
    role: '안수집사',
    gender: '남',
    avatar: '',
    isNewcomer: false,
    myGroup: true,
    group: '2교구 · 사랑3순',
    org: '남선교회',
    birthDate: '1966-08-19',
    birthType: '양력',
    phone: '010-3319-7732',
    address: '서울시 서초구 반포대로 123, 래미안 104동 802호',
    job: '건축설계사무소 소장',
    anniversary: '1994-05-14 (결혼기념일)',
    emergencyContact: '김은혜 (배우자) · 010-4821-7732',
    isHouseholdHead: true,
    householdName: '박영수 가정',
    family: [
      { relation: '배우자', linkedId: 'm1', name: '김은혜', faithStatus: '본교회 출석 (권사)' },
      { relation: '자녀', linkedId: 'm3', name: '박민준', faithStatus: '본교회 출석 (청년부)' }
    ],
    registeredDate: '2008-03-09',
    registerType: '이명',
    baptismType: '성인세례',
    baptismDate: '1994-04-03',
    baptismChurch: '새소망교회',
    trainings: ['새가족반', '제자반 3기', '남성사역반'],
    ministries: ['안내위원', '시설관리위원회'],
    gifts: ['건축/수리', '운전봉사'],
    needsVisit: false,
    pinnedPrayer: '회사 프로젝트 지혜로운 마무리를 위해, 가정의 영적 제사장 역할 감당하도록',
    visitations: [
      {
        id: 'v3',
        date: '2026-10-15',
        type: '전화심방',
        author: '이목자 순장',
        note: '지방 현장 출장이 잦아 피곤해하심. 주일 예배만큼은 꼭 지키려 노력 중.',
        prayer: '출장 중 안전과 체력 보호를 위해',
        answered: true
      }
    ]
  },
  {
    id: 'm3',
    name: '박민준',
    role: '청년',
    gender: '남',
    avatar: '',
    isNewcomer: false,
    myGroup: false,
    group: '청년부 · 다윗마을',
    org: '청년1부',
    birthDate: '2000-12-18',
    birthType: '양력', // 12월 양력 생일
    phone: '010-8912-3049',
    address: '서울시 서초구 반포대로 123, 래미안 104동 802호',
    job: '대학원생 / 백엔드 개발 준비',
    anniversary: '',
    emergencyContact: '김은혜 (모친) · 010-4821-7732',
    isHouseholdHead: false,
    householdName: '박영수 가정',
    family: [
      { relation: '부친', linkedId: 'm2', name: '박영수', faithStatus: '본교회 출석 (안수집사)' },
      { relation: '모친', linkedId: 'm1', name: '김은혜', faithStatus: '본교회 출석 (권사)' }
    ],
    registeredDate: '2008-03-09',
    registerType: '모태신앙',
    baptismType: '입교',
    baptismDate: '2016-05-08',
    baptismChurch: '은혜교회',
    trainings: ['청년제자반', '성경통독 1회'],
    ministries: ['방송실(음향/영상)', '청년찬양팀'],
    gifts: ['IT/개발', '음향장비', '기타연주'],
    needsVisit: true,
    pinnedPrayer: '하반기 개발자 채용 면접에서 하나님의 인도하심을 경험하도록',
    visitations: [
      {
        id: 'v4',
        date: '2026-10-02',
        type: '커피·만남',
        author: '정전도사',
        note: '취업 준비로 최근 주일 오후 모임 참석이 어려움. 격려 및 기도 나눔 필요.',
        prayer: '마음의 평안과 진로의 문이 열리도록',
        answered: false
      }
    ]
  },
  {
    id: 'm4',
    name: '최서연',
    role: '성도',
    gender: '여',
    avatar: '',
    isNewcomer: true,
    myGroup: true,
    group: '2교구 · 사랑3순',
    org: '새가족부',
    birthDate: '1991-12-22',
    birthType: '양력', // 12월 생일
    phone: '010-5504-9182',
    address: '서울시 서초구 사평대로 55길 18, 302호',
    job: 'UX 디자이너',
    anniversary: '',
    emergencyContact: '최민호 (부친) · 010-2291-4401',
    isHouseholdHead: true,
    householdName: '최서연 가정',
    family: [
      { relation: '부친', linkedId: '', name: '최민호', faithStatus: '타교회 출석' }
    ],
    registeredDate: '2026-11-22',
    registerType: '새가족',
    baptismType: '미세례',
    baptismDate: '',
    baptismChurch: '',
    trainings: ['새가족반 진행중 (2주차)'],
    ministries: [],
    gifts: ['디자인', 'PPT제작'],
    needsVisit: true,
    pinnedPrayer: '직장 이직 후 서울 생활에 잘 정착하고, 새가족반 4주 과정을 은혜롭게 수료하도록',
    visitations: [
      {
        id: 'v5',
        date: '2026-11-25',
        type: '전화심방',
        author: '이목자 순장',
        note: '첫 방문 후 안부 전화. 교회 분위기가 따뜻해서 좋았다고 하심. 다음 주 순모임 초대함.',
        prayer: '순모임에 자연스럽게 적응하도록',
        answered: false
      }
    ]
  },
  {
    id: 'm5',
    name: '정하윤',
    role: '학생',
    gender: '여',
    avatar: '',
    isNewcomer: false,
    myGroup: false,
    group: '교육부 · 유초등부 4학년',
    org: '유초등부',
    birthDate: '2016-06-11',
    birthType: '양력',
    phone: '010-7741-2093',
    address: '서울시 강남구 논현로 88, 203동 1104호',
    job: '서초초등학교 4학년',
    anniversary: '',
    emergencyContact: '한지영 (모친) · 010-6102-8834',
    isHouseholdHead: false,
    householdName: '정우성 가정',
    family: [
      { relation: '모친', linkedId: 'm6', name: '한지영', faithStatus: '본교회 출석 (집사)' }
    ],
    registeredDate: '2018-04-01',
    registerType: '모태신앙',
    baptismType: '유아세례',
    baptismDate: '2017-05-07',
    baptismChurch: '은혜교회',
    trainings: ['어린이성경암송반'],
    ministries: ['어린이찬양율동팀'],
    gifts: ['피아노', '율동'],
    needsVisit: false,
    pinnedPrayer: '성경 암송 대회를 기쁘게 준비하고, 학교 친구들에게 좋은 본이 되도록',
    visitations: [
      {
        id: 'v6',
        date: '2026-11-10',
        type: '전화심방',
        author: '김교사',
        note: '어머님과 통화. 최근 반 친구와 다툼이 있어 속상해했으나 기도하며 화해함.',
        prayer: '친구 관계가 회복되고 밝게 자라도록',
        answered: true
      }
    ]
  },
  {
    id: 'm6',
    name: '한지영',
    role: '집사',
    gender: '여',
    avatar: '',
    isNewcomer: false,
    myGroup: true,
    group: '2교구 · 사랑3순',
    org: '여전도회',
    birthDate: '1984-03-15',
    birthType: '양력',
    phone: '010-6102-8834',
    address: '서울시 강남구 논현로 88, 203동 1104호',
    job: '약사',
    anniversary: '2014-10-18 (결혼기념일)',
    emergencyContact: '정우성 (배우자) · 010-9104-5521',
    isHouseholdHead: false,
    householdName: '정우성 가정',
    family: [
      { relation: '자녀', linkedId: 'm5', name: '정하윤', faithStatus: '본교회 출석 (유초등부)' },
      { relation: '배우자', linkedId: '', name: '정우성', faithStatus: '비신자 (중보대상)' }
    ],
    registeredDate: '2018-04-01',
    registerType: '이명',
    baptismType: '성인세례',
    baptismDate: '2010-12-25',
    baptismChurch: '은혜교회',
    trainings: ['새가족반', '어머니기도회'],
    ministries: ['유초등부 교사', '식당봉사'],
    gifts: ['의료/보건', '어린이교육'],
    needsVisit: true,
    pinnedPrayer: '남편(정우성)의 마음이 열려 성탄절 예배에 함께 참석할 수 있도록',
    visitations: [
      {
        id: 'v7',
        date: '2026-09-20',
        type: '가정심방',
        author: '이목자 순장',
        note: '약국 업무가 바빠 수요일 모임 참석을 못 하고 있음. 성탄절 전도 초청장 전달 예정.',
        prayer: '남편의 성탄 예배 동행',
        answered: false
      }
    ]
  }
];

const INITIAL_SCHEDULES = [
  {
    id: 's1',
    date: '2026-12-08',
    time: '14:00',
    type: '가정심방',
    memberId: 'm4',
    memberName: '최서연',
    author: '이목자 순장',
    note: '새가족 정착 심방 (자택 근처 카페)'
  },
  {
    id: 's2',
    date: '2026-12-11',
    time: '11:00',
    type: '전화심방',
    memberId: 'm6',
    memberName: '한지영',
    author: '이목자 순장',
    note: '성탄절 초청 관련 안부 전화'
  }
];
