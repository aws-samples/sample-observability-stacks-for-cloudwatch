FROM public.ecr.aws/docker/library/python:3.13-slim
WORKDIR /app

COPY requirements.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

ENV OTEL_PYTHON_DISABLED_INSTRUMENTATIONS=logging

RUN useradd -m -u 1000 bedrock_agentcore
USER bedrock_agentcore

EXPOSE 8080

COPY . .

CMD ["opentelemetry-instrument", "python", "-m", "aws_support_agent"]
