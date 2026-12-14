\set ON_ERROR_STOP on
\getenv ronca_senha RONCA_DB_PASSWORD
\if :{?ronca_senha}
    SELECT format('CREATE ROLE ronca LOGIN PASSWORD %L', :'ronca_senha')
    WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ronca')
    \gexec
    SELECT 'CREATE DATABASE ronca OWNER ronca'
    WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'ronca')
    \gexec
\else
    \echo Defina RONCA_DB_PASSWORD antes de executar este script.
    \quit
\endif
