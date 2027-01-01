#ifndef OMP_H
#define OMP_H
/* Stub para compilar wlsm2big sem OpenMP (single-thread). */
inline int omp_get_max_threads(){ return 1; }
inline int omp_get_thread_num(){ return 0; }
#endif
