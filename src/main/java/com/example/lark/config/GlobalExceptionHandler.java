package com.example.lark.config;

import com.example.lark.common.BizException;
import com.example.lark.entity.Result;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {

    /** 参数校验失败（@Valid 上的 message） */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public Result<Object> handleValidError(MethodArgumentNotValidException e) {
        FieldError fieldError = e.getBindingResult().getFieldError();
        String msg = fieldError == null ? "参数校验失败" : fieldError.getDefaultMessage();
        return Result.fail(msg);
    }

    /**
     * 业务异常：Service 里主动抛出的 BizException，直接取它的 message 返回。
     * 必须放在 Exception 兜底之前声明，Spring 会优先匹配最具体的异常类型。
     */
    @ExceptionHandler(BizException.class)
    public Result<Object> handleBiz(BizException e) {
        return Result.fail(e.getMessage());
    }

    @ExceptionHandler(Exception.class)
    public Result<Object> handleAll(Exception e) {
        e.printStackTrace();
        return Result.fail("异常：" + e.getMessage());
    }
}
